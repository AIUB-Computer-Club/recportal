<?php
// Campaign logic shared by the API and the send worker.
//
// Lifecycle of one email (email_messages.status):
//   draft      prepared for review — NOTHING is sent from this state
//   queued     admin clicked Send; the worker will pick it up
//   sending    claimed by the worker right now
//   sent       handed to the server's mail system
//   bounced    a delivery-failure report came back (check-bounces.php)
//   failed     could not be handed over after retries
//   cancelled  admin cancelled before it was sent (can be prepared again)

require_once __DIR__ . '/template.php';
require_once __DIR__ . '/mailer.php';

const CAMPAIGN_STATUSES_ALLOWED = array('unreviewed', 'interviewed', 'selected', 'hold', 'rejected');

function season_upload_info($seasonId) {
    $stmt = db()->prepare(
        'SELECT s.id, s.name, s.last_uploaded_at,
            (SELECT COUNT(*) FROM applicants a WHERE a.season_id = s.id AND a.added_at < s.last_uploaded_at) AS older_count
         FROM seasons s WHERE s.id = ?'
    );
    $stmt->execute(array($seasonId));
    $row = $stmt->fetch();
    if (!$row) fail(404, 'Season not found');
    return array(
        'id' => (int) $row['id'],
        'name' => $row['name'],
        'lastUploadedAt' => $row['last_uploaded_at'],
        // "New" only makes sense once a season has had more than one upload.
        'hasEarlierUploads' => (int) $row['older_count'] > 0,
    );
}

function is_new_applicant($addedAt, array $seasonInfo) {
    return $seasonInfo['hasEarlierUploads'] && $addedAt !== null && $addedAt === $seasonInfo['lastUploadedAt'];
}

const CALL_FILTER_VALUES = array('none', 'confirmed', 'no_answer', 'call_back', 'switched_off', 'wrong_number', 'declined', 'other');

// Who an email is for. Stored as JSON in email_campaigns.status_filter:
//   statuses        evaluation statuses (empty = any)
//   shortlisted     true = only shortlisted applicants
//   slotIds         only these slots (0 = "no slot")
//   callOutcomes    last call outcome ('none' = never called)
//   removedReceived campaign ID: removed applicants who were sent that email (cancellation notices)
// Older campaigns stored a plain list of statuses; that is still understood.
function normalize_recipient_filter($filter) {
    if (is_string($filter)) $filter = json_decode($filter, true);
    if (!is_array($filter)) $filter = array();
    if ($filter && array_keys($filter) === range(0, count($filter) - 1)) $filter = array('statuses' => $filter);
    $list = function ($key, $allowed = null) use ($filter) {
        $values = isset($filter[$key]) && is_array($filter[$key]) ? array_values($filter[$key]) : array();
        return $allowed === null ? $values : array_values(array_intersect($values, $allowed));
    };
    return array(
        'statuses' => $list('statuses', CAMPAIGN_STATUSES_ALLOWED),
        'shortlisted' => !empty($filter['shortlisted']),
        'slotIds' => array_values(array_map('intval', $list('slotIds'))),
        'callOutcomes' => $list('callOutcomes', CALL_FILTER_VALUES),
        'removedReceived' => !empty($filter['removedReceived']) ? (int) $filter['removedReceived'] : null,
    );
}

// Kept for callers that only need the evaluation statuses.
function decode_status_filter($json) {
    $f = normalize_recipient_filter($json);
    return $f['statuses'];
}

// Applicants of a season matching a recipient filter (see normalize_recipient_filter).
function season_recipients($seasonId, $filter = array()) {
    $f = normalize_recipient_filter($filter);
    $stmt = db()->prepare(
        "SELECT a.student_id, a.full_name, a.email, a.data, a.raw, a.added_at, a.shortlisted, a.slot_id, a.is_removed,
                COALESCE(e.status, 'unreviewed') AS status,
                s.label AS slot_label, s.starts_at AS slot_starts_at, s.ends_at AS slot_ends_at, s.venue AS slot_venue,
                (SELECT c.outcome FROM call_logs c WHERE c.season_id = a.season_id AND c.student_id = a.student_id ORDER BY c.id DESC LIMIT 1) AS last_call
         FROM applicants a
         LEFT JOIN evaluations e ON e.season_id = a.season_id AND e.student_id = a.student_id
         LEFT JOIN slots s ON s.id = a.slot_id
         WHERE a.season_id = ? AND a.is_removed = ?
         ORDER BY a.position, a.id"
    );
    $stmt->execute(array($seasonId, $f['removedReceived'] ? 1 : 0));

    $received = null;
    if ($f['removedReceived']) {
        $r = db()->prepare("SELECT student_id FROM email_messages WHERE campaign_id = ? AND status IN ('sent', 'bounced')");
        $r->execute(array($f['removedReceived']));
        $received = array_flip($r->fetchAll(PDO::FETCH_COLUMN));
    }

    $rows = array();
    foreach ($stmt->fetchAll() as $row) {
        if ($received !== null && !isset($received[$row['student_id']])) continue;
        if ($f['statuses'] && !in_array($row['status'], $f['statuses'], true)) continue;
        if ($f['shortlisted'] && !$row['shortlisted']) continue;
        if ($f['slotIds'] && !in_array((int) $row['slot_id'], $f['slotIds'], true)) continue;
        if ($f['callOutcomes'] && !in_array($row['last_call'] === null ? 'none' : $row['last_call'], $f['callOutcomes'], true)) continue;
        $row['data'] = json_decode($row['data'], true) ?: array();
        $row['raw'] = json_decode($row['raw'], true) ?: array();
        $rows[] = $row;
    }
    return $rows;
}

function recipient_vars(array $row, $seasonName) {
    $slot = !empty($row['slot_id']) ? array(
        'label' => $row['slot_label'],
        'starts_at' => $row['slot_starts_at'],
        'ends_at' => $row['slot_ends_at'],
        'venue' => $row['slot_venue'],
    ) : null;
    return applicant_vars($row['data'], $row['raw'], $seasonName, $row['status'], $slot);
}

// Placeholders that exist for this season: CSV headers + built-ins.
function season_placeholders($seasonId) {
    $stmt = db()->prepare('SELECT raw FROM applicants WHERE season_id = ? AND is_removed = 0');
    $stmt->execute(array($seasonId));
    $labels = array();
    foreach (builtin_placeholder_labels() as $label) $labels[placeholder_key($label)] = array('label' => $label, 'builtIn' => true);
    foreach ($stmt->fetchAll(PDO::FETCH_COLUMN) as $rawJson) {
        foreach (array_keys(json_decode($rawJson, true) ?: array()) as $header) {
            $key = placeholder_key($header);
            if ($key !== '' && !isset($labels[$key])) $labels[$key] = array('label' => (string) $header, 'builtIn' => false);
        }
    }
    return $labels;
}

// Placeholders in subject/body that this season can never fill.
function unknown_placeholders($subject, $body, array $known) {
    $unknown = array();
    foreach (array_merge(used_placeholders($subject), used_placeholders($body)) as $key => $raw) {
        if (!isset($known[$key])) $unknown[] = $raw;
    }
    return array_values(array_unique($unknown));
}

function load_campaign($id) {
    $stmt = db()->prepare('SELECT * FROM email_campaigns WHERE id = ?');
    $stmt->execute(array((int) $id));
    $c = $stmt->fetch();
    if (!$c) fail(404, 'Email not found');
    $c['id'] = (int) $c['id'];
    $c['season_id'] = (int) $c['season_id'];
    return $c;
}

// Applicants in the campaign's filter who have not received it (no message, or only a cancelled one).
function campaign_pending_rows(array $campaign) {
    $stmt = db()->prepare("SELECT student_id FROM email_messages WHERE campaign_id = ? AND status <> 'cancelled'");
    $stmt->execute(array($campaign['id']));
    $handled = array_flip($stmt->fetchAll(PDO::FETCH_COLUMN));
    $pending = array();
    foreach (season_recipients($campaign['season_id'], $campaign['status_filter']) as $row) {
        if (!isset($handled[$row['student_id']])) $pending[] = $row;
    }
    return $pending;
}

// (Re)builds the campaign's drafts for everyone pending. Nothing is sent.
// Returns array(drafts, skipped). Rows with an invalid email or an empty placeholder value are skipped.
function prepare_campaign_drafts(array $campaign, $userId) {
    $pdo = db();
    $season = season_upload_info($campaign['season_id']);
    $pdo->prepare("DELETE FROM email_messages WHERE campaign_id = ? AND status = 'draft'")->execute(array($campaign['id']));

    $drafts = array();
    $skipped = array();
    $insert = $pdo->prepare(
        "INSERT INTO email_messages (campaign_id, season_id, student_id, to_email, to_name, subject, body, status, attempts, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'draft', 0, ?, NOW())
         ON DUPLICATE KEY UPDATE to_email = VALUES(to_email), to_name = VALUES(to_name), subject = VALUES(subject),
           body = VALUES(body), status = 'draft', attempts = 0, last_error = NULL, next_attempt_at = NULL,
           queued_at = NULL, sent_at = NULL, created_by = VALUES(created_by), created_at = NOW()"
    );

    foreach (campaign_pending_rows($campaign) as $row) {
        $name = $row['full_name'];
        $isNew = is_new_applicant($row['added_at'], $season);
        if (!is_valid_email($row['email'])) {
            $skipped[] = array('studentId' => $row['student_id'], 'name' => $name, 'email' => $row['email'], 'isNew' => $isNew, 'reason' => $row['email'] === '' ? 'No email address' : 'Invalid email address');
            continue;
        }
        $vars = recipient_vars($row, $season['name']);
        $subject = render_template($campaign['subject'], $vars);
        $body = render_template($campaign['body'], $vars);
        $empty = array_values(array_unique(array_merge($subject['empty'], $body['empty'])));
        if ($empty) {
            $skipped[] = array('studentId' => $row['student_id'], 'name' => $name, 'email' => $row['email'], 'isNew' => $isNew, 'reason' => 'Empty: ' . implode(', ', $empty));
            continue;
        }
        $insert->execute(array($campaign['id'], $campaign['season_id'], $row['student_id'], $row['email'], $name, mb_substr($subject['text'], 0, 255), $body['text'], $userId));
        $drafts[] = array('studentId' => $row['student_id'], 'name' => $name, 'email' => $row['email'], 'isNew' => $isNew, 'subject' => $subject['text']);
    }
    return array($drafts, $skipped);
}

function campaign_counts($campaignId) {
    $stmt = db()->prepare('SELECT status, COUNT(*) AS n FROM email_messages WHERE campaign_id = ? GROUP BY status');
    $stmt->execute(array($campaignId));
    $counts = array('draft' => 0, 'queued' => 0, 'sending' => 0, 'sent' => 0, 'failed' => 0, 'bounced' => 0, 'cancelled' => 0);
    foreach ($stmt->fetchAll() as $row) $counts[$row['status']] = (int) $row['n'];
    return $counts;
}

// Pauses a sending campaign whose bounce rate is high — usually a sign of bad addresses,
// and continuing would hurt the domain's reputation.
function auto_pause_on_bounces($campaignId) {
    $c = campaign_counts($campaignId);
    $delivered = $c['sent'] + $c['bounced'];
    if ($delivered >= 20 && $c['bounced'] / $delivered > 0.05) {
        $stmt = db()->prepare("UPDATE email_campaigns SET status = 'paused', pause_reason = ? WHERE id = ? AND status = 'sending'");
        $stmt->execute(array('Paused automatically: more than 5% of emails bounced. Check the addresses before resuming.', $campaignId));
        return $stmt->rowCount() > 0;
    }
    return false;
}
