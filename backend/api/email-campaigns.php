<?php
// Emails to applicants (super admin and PR; pressing Send needs can_send_email()).
//
// Nothing is ever sent without an explicit "send" action: "prepare" only creates drafts for review,
// and "send" requires the number of drafts the admin saw, so a stale screen cannot email anyone extra.
require __DIR__ . '/_init.php';
require_once PRIVATE_DIR . '/mail/campaigns.php';

// Super admins and PR. Sending (and pause/resume/cancel) also needs can_send_email().
$user = require_user(array('super_admin', 'pr'));
$pdo = db();

const MAX_TESTS_PER_10_MINUTES = 10;

function require_active_season() {
    $season = active_season();
    if (!$season) fail(409, 'Activate a season first. Emails are sent to the active season only.');
    return $season;
}

function campaign_for_active_season($id) {
    $campaign = load_campaign($id);
    $season = require_active_season();
    if ($campaign['season_id'] !== $season['id']) fail(409, 'This email belongs to a season that is not active.');
    return $campaign;
}

function campaign_out(array $c, array $seasonInfo, $withPending = true) {
    $out = array(
        'id' => $c['id'],
        'name' => $c['name'],
        'status' => $c['status'],
        'pauseReason' => $c['pause_reason'],
        'statuses' => decode_status_filter($c['status_filter']),
        'filter' => normalize_recipient_filter($c['status_filter']),
        'templateId' => $c['template_id'] !== null ? (int) $c['template_id'] : null,
        'subject' => $c['subject'],
        'body' => $c['body'],
        'createdAt' => $c['created_at'],
        'counts' => campaign_counts($c['id']),
    );
    if ($withPending) {
        $pending = campaign_pending_rows($c);
        $out['pending'] = count($pending);
        $out['pendingNew'] = count(array_filter($pending, function ($row) use ($seasonInfo) {
            return is_new_applicant($row['added_at'], $seasonInfo);
        }));
    }
    return $out;
}

function message_out(array $m) {
    return array(
        'id' => (int) $m['id'],
        'studentId' => $m['student_id'],
        'name' => $m['to_name'],
        'email' => $m['to_email'],
        'subject' => $m['subject'],
        'status' => $m['status'],
        'attempts' => (int) $m['attempts'],
        'error' => $m['last_error'],
        'queuedAt' => $m['queued_at'],
        'sentAt' => $m['sent_at'],
        'bouncedAt' => $m['bounced_at'],
        'bounceReason' => $m['bounce_reason'],
        'isTest' => (bool) $m['is_test'],
        'createdAt' => $m['created_at'],
    );
}

function validated_text($body) {
    $subject = trim(isset($body['subject']) ? (string) $body['subject'] : '');
    $text = isset($body['body']) ? str_replace("\r\n", "\n", (string) $body['body']) : '';
    if ($subject === '' || mb_strlen($subject) > 200) fail(422, 'Subject is required (max 200 characters).');
    if (trim($text) === '' || mb_strlen($text) > 20000) fail(422, 'Body is required (max 20,000 characters).');
    return array($subject, $text);
}

function check_placeholders($seasonId, $subject, $body) {
    $unknown = unknown_placeholders($subject, $body, season_placeholders($seasonId));
    if ($unknown) {
        fail(422, 'These placeholders do not match any column in this season\'s CSV: {{' . implode('}}, {{', $unknown) . '}}', array('unknownPlaceholders' => $unknown));
    }
}

// One applicant's variables, or the first applicant's when no ID is given.
function sample_recipient($seasonId, $studentId) {
    $rows = season_recipients($seasonId, array());
    if (!$rows) fail(409, 'This season has no applicants yet.');
    foreach ($rows as $row) {
        if ($studentId === '' || $row['student_id'] === $studentId) return $row;
    }
    fail(404, 'Applicant not found in the active season.');
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $view = isset($_GET['view']) ? $_GET['view'] : 'list';
    $season = active_season();
    if (!$season) json_out(array('season' => null, 'campaigns' => array(), 'applicants' => array(), 'placeholders' => array()));
    $info = season_upload_info($season['id']);

    if ($view === 'list') {
        $stmt = $pdo->prepare('SELECT * FROM email_campaigns WHERE season_id = ? ORDER BY created_at DESC, id DESC');
        $stmt->execute(array($season['id']));
        $campaigns = array();
        foreach ($stmt->fetchAll() as $c) {
            $c['id'] = (int) $c['id'];
            $c['season_id'] = (int) $c['season_id'];
            $campaigns[] = campaign_out($c, $info);
        }
        $tests = $pdo->prepare('SELECT * FROM email_messages WHERE season_id = ? AND is_test = 1 ORDER BY id DESC LIMIT 10');
        $tests->execute(array($season['id']));
        json_out(array(
            'season' => $season,
            'campaigns' => $campaigns,
            'recentTests' => array_map('message_out', $tests->fetchAll()),
            'perMinute' => defined('MAIL_PER_MINUTE') ? MAIL_PER_MINUTE : 3,
            'canSend' => can_send_email($user),
            // For the recipient filter on New email.
            'slots' => array_map(function ($s) {
                return array('id' => (int) $s['id'], 'label' => $s['label'], 'startsAt' => $s['starts_at'], 'endsAt' => $s['ends_at'], 'venue' => $s['venue']);
            }, $pdo->query('SELECT id, label, starts_at, ends_at, venue FROM slots WHERE season_id = ' . (int) $season['id'] . ' ORDER BY position, id')->fetchAll()),
        ));
    }

    if ($view === 'detail') {
        $campaign = load_campaign(isset($_GET['id']) ? $_GET['id'] : 0);
        if ($campaign['season_id'] !== $season['id']) fail(409, 'This email belongs to a season that is not active.');
        $stmt = $pdo->prepare(
            "SELECT * FROM email_messages WHERE campaign_id = ?
             ORDER BY FIELD(status, 'failed', 'bounced', 'sending', 'queued', 'draft', 'sent', 'cancelled'), id"
        );
        $stmt->execute(array($campaign['id']));
        $pending = array_map(function ($row) use ($info) {
            return array('studentId' => $row['student_id'], 'name' => $row['full_name'], 'isNew' => is_new_applicant($row['added_at'], $info));
        }, campaign_pending_rows($campaign));
        $out = campaign_out($campaign, $info, false);
        $out['pending'] = count($pending);
        $out['pendingList'] = $pending;
        json_out(array('campaign' => $out, 'messages' => array_map('message_out', $stmt->fetchAll())));
    }

    if ($view === 'placeholders') {
        $rows = season_recipients($season['id'], array());
        $sample = $rows ? recipient_vars($rows[0], $season['name']) : array();
        $list = array();
        foreach (season_placeholders($season['id']) as $key => $p) {
            $list[] = array('label' => $p['label'], 'builtIn' => $p['builtIn'], 'sample' => isset($sample[$key]) ? $sample[$key]['value'] : '');
        }
        json_out(array('season' => $season, 'placeholders' => $list));
    }

    if ($view === 'applicants') {
        $campaigns = $pdo->prepare('SELECT id, name FROM email_campaigns WHERE season_id = ? ORDER BY created_at, id');
        $campaigns->execute(array($season['id']));
        $campaignList = array_map(function ($c) {
            return array('id' => (int) $c['id'], 'name' => $c['name']);
        }, $campaigns->fetchAll());

        $messages = $pdo->prepare('SELECT campaign_id, student_id, status, sent_at, bounce_reason, last_error FROM email_messages WHERE season_id = ? AND campaign_id IS NOT NULL');
        $messages->execute(array($season['id']));
        $byStudent = array();
        foreach ($messages->fetchAll() as $m) {
            $byStudent[$m['student_id']][(int) $m['campaign_id']] = array(
                'status' => $m['status'],
                'sentAt' => $m['sent_at'],
                'detail' => $m['bounce_reason'] ?: $m['last_error'],
            );
        }
        $applicants = array();
        foreach (season_recipients($season['id'], array()) as $row) {
            $applicants[] = array(
                'studentId' => $row['student_id'],
                'name' => $row['full_name'],
                'email' => $row['email'],
                'status' => $row['status'],
                'isNew' => is_new_applicant($row['added_at'], $info),
                'emails' => isset($byStudent[$row['student_id']]) ? $byStudent[$row['student_id']] : new stdClass(),
            );
        }
        json_out(array('season' => $season, 'campaigns' => $campaignList, 'applicants' => $applicants));
    }

    fail(400, 'Unknown view');
}

require_method('POST');
$body = read_json();
$action = isset($body['action']) ? $body['action'] : '';

if ($action === 'preview') {
    $season = require_active_season();
    list($subject, $text) = validated_text($body);
    $row = sample_recipient($season['id'], trim(isset($body['studentId']) ? (string) $body['studentId'] : ''));
    $vars = recipient_vars($row, $season['name']);
    $s = render_template($subject, $vars);
    $b = render_template($text, $vars);
    json_out(array(
        'studentId' => $row['student_id'],
        'name' => $row['full_name'],
        'email' => $row['email'],
        'subject' => $s['text'],
        'body' => $b['text'],
        'unknown' => unknown_placeholders($subject, $text, season_placeholders($season['id'])),
        'empty' => array_values(array_unique(array_merge($s['empty'], $b['empty']))),
    ));
}

if ($action === 'test') {
    $season = require_active_season();
    list($subject, $text) = validated_text($body);
    $to = trim(isset($body['to']) ? (string) $body['to'] : '');
    if (!is_valid_email($to)) fail(422, 'Enter a valid email address to send the test to.');
    check_placeholders($season['id'], $subject, $text);

    $recent = $pdo->prepare('SELECT COUNT(*) FROM email_messages WHERE is_test = 1 AND created_by = ? AND created_at > (NOW() - INTERVAL 10 MINUTE)');
    $recent->execute(array($user['id']));
    if ((int) $recent->fetchColumn() >= MAX_TESTS_PER_10_MINUTES) fail(429, 'Too many test emails. Wait a few minutes.');

    $row = sample_recipient($season['id'], trim(isset($body['studentId']) ? (string) $body['studentId'] : ''));
    $vars = recipient_vars($row, $season['name']);
    $renderedSubject = '[TEST] ' . render_template($subject, $vars)['text'];
    $renderedBody = render_template($text, $vars)['text'];

    $pdo->prepare(
        "INSERT INTO email_messages (campaign_id, season_id, student_id, to_email, to_name, subject, body, status, attempts, is_test, created_by, queued_at)
         VALUES (NULL, ?, ?, ?, ?, ?, ?, 'sending', 1, 1, ?, NOW())"
    )->execute(array($season['id'], $row['student_id'], $to, '', mb_substr($renderedSubject, 0, 255), $renderedBody, $user['id']));
    $id = (int) $pdo->lastInsertId();

    list($ok, $messageId, $error) = send_mail(array('id' => $id, 'to_email' => $to, 'to_name' => '', 'subject' => $renderedSubject, 'body' => $renderedBody));
    if ($ok) {
        $pdo->prepare("UPDATE email_messages SET status = 'sent', sent_at = NOW(), message_id = ? WHERE id = ?")->execute(array($messageId, $id));
    } else {
        $pdo->prepare("UPDATE email_messages SET status = 'failed', last_error = ? WHERE id = ?")->execute(array(mb_substr((string) $error, 0, 500), $id));
    }
    audit($user['id'], $season['id'], $row['student_id'], 'email_test', null, $to . ($ok ? '' : ' (failed)'));
    if (!$ok) fail(502, 'The test email could not be handed to the mail server: ' . $error);
    json_out(array('success' => true, 'id' => $id));
}

if ($action === 'prepare') {
    $season = require_active_season();
    if (!empty($body['campaignId'])) {
        $campaign = campaign_for_active_season($body['campaignId']);
    } else {
        $name = trim(isset($body['name']) ? (string) $body['name'] : '');
        if ($name === '' || mb_strlen($name) > 100) fail(422, 'Give this email a name, e.g. "Viva slot" (max 100 characters).');
        $filter = normalize_recipient_filter(array(
            'statuses' => isset($body['statuses']) ? $body['statuses'] : array(),
            'shortlisted' => !empty($body['shortlisted']),
            'slotIds' => isset($body['slotIds']) ? $body['slotIds'] : array(),
            'callOutcomes' => isset($body['callOutcomes']) ? $body['callOutcomes'] : array(),
            'removedReceived' => isset($body['removedReceived']) ? $body['removedReceived'] : null,
        ));
        if ($filter['removedReceived']) {
            $source = load_campaign($filter['removedReceived']);
            if ($source['season_id'] !== $season['id']) fail(422, 'Choose an email from this season.');
        }
        $tpl = $pdo->prepare('SELECT * FROM email_templates WHERE id = ?');
        $tpl->execute(array(isset($body['templateId']) ? (int) $body['templateId'] : 0));
        $template = $tpl->fetch();
        if (!$template) fail(422, 'Choose a template.');
        check_placeholders($season['id'], $template['subject'], $template['body']);

        $exists = $pdo->prepare('SELECT COUNT(*) FROM email_campaigns WHERE season_id = ? AND name = ?');
        $exists->execute(array($season['id'], $name));
        if ((int) $exists->fetchColumn() > 0) fail(409, 'An email with this name already exists in this season. Open it instead.');

        $pdo->prepare('INSERT INTO email_campaigns (season_id, name, template_id, subject, body, status_filter, status, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
            ->execute(array($season['id'], $name, $template['id'], $template['subject'], $template['body'], json_encode($filter), 'draft', $user['id']));
        $campaign = load_campaign($pdo->lastInsertId());
        audit($user['id'], $season['id'], null, 'email_create', null, $name);
    }

    check_placeholders($campaign['season_id'], $campaign['subject'], $campaign['body']);
    list($drafts, $skipped) = prepare_campaign_drafts($campaign, $user['id']);
    $preview = null;
    if ($drafts) {
        $first = $pdo->prepare("SELECT * FROM email_messages WHERE campaign_id = ? AND status = 'draft' ORDER BY id LIMIT 1");
        $first->execute(array($campaign['id']));
        $firstRow = $first->fetch();
        $preview = message_out($firstRow);
        $preview['body'] = $firstRow['body'];
    }
    json_out(array('campaignId' => $campaign['id'], 'drafts' => $drafts, 'skipped' => $skipped, 'preview' => $preview));
}

if ($action === 'update_text') {
    $campaign = campaign_for_active_season(isset($body['campaignId']) ? $body['campaignId'] : 0);
    list($subject, $text) = validated_text($body);
    check_placeholders($campaign['season_id'], $subject, $text);
    $pdo->prepare('UPDATE email_campaigns SET subject = ?, body = ? WHERE id = ?')->execute(array($subject, $text, $campaign['id']));
    audit($user['id'], $campaign['season_id'], null, 'email_edit', null, $campaign['name']);
    // Already-sent emails keep the text they were sent with; drafts are rebuilt with the new text.
    $campaign['subject'] = $subject;
    $campaign['body'] = $text;
    $counts = campaign_counts($campaign['id']);
    if ($counts['draft'] > 0) prepare_campaign_drafts($campaign, $user['id']);
    json_out(array('success' => true));
}

if ($action === 'send') {
    require_send_permission($user);
    $campaign = campaign_for_active_season(isset($body['campaignId']) ? $body['campaignId'] : 0);
    $expected = isset($body['count']) ? (int) $body['count'] : -1;
    $drafts = campaign_counts($campaign['id'])['draft'];
    if ($drafts === 0) fail(422, 'There are no prepared emails to send.');
    if ($drafts !== $expected) fail(409, "The list changed ($drafts prepared, $expected shown). Review it again before sending.");

    $pdo->beginTransaction();
    $pdo->prepare("UPDATE email_messages SET status = 'queued', queued_at = NOW(), next_attempt_at = NULL WHERE campaign_id = ? AND status = 'draft'")
        ->execute(array($campaign['id']));
    $pdo->prepare("UPDATE email_campaigns SET status = 'sending', pause_reason = NULL WHERE id = ?")->execute(array($campaign['id']));
    audit($user['id'], $campaign['season_id'], null, 'email_send', null, $campaign['name'] . ': ' . $drafts . ' email(s)');
    $pdo->commit();
    json_out(array('success' => true, 'queued' => $drafts));
}

if (in_array($action, array('discard_drafts', 'pause', 'resume', 'cancel', 'retry_failed', 'delete'), true)) {
    if (in_array($action, array('pause', 'resume', 'cancel'), true)) require_send_permission($user);
    $campaign = campaign_for_active_season(isset($body['campaignId']) ? $body['campaignId'] : 0);
    $id = $campaign['id'];

    if ($action === 'discard_drafts') {
        $pdo->prepare("DELETE FROM email_messages WHERE campaign_id = ? AND status = 'draft'")->execute(array($id));
    } elseif ($action === 'pause') {
        $pdo->prepare("UPDATE email_campaigns SET status = 'paused', pause_reason = NULL WHERE id = ? AND status = 'sending'")->execute(array($id));
    } elseif ($action === 'resume') {
        $counts = campaign_counts($id);
        $next = $counts['queued'] + $counts['sending'] > 0 ? 'sending' : 'idle';
        $pdo->prepare("UPDATE email_campaigns SET status = ?, pause_reason = NULL WHERE id = ? AND status = 'paused'")->execute(array($next, $id));
    } elseif ($action === 'cancel') {
        $pdo->prepare("UPDATE email_messages SET status = 'cancelled' WHERE campaign_id = ? AND status = 'queued'")->execute(array($id));
        $pdo->prepare("UPDATE email_campaigns SET status = 'idle', pause_reason = NULL WHERE id = ?")->execute(array($id));
    } elseif ($action === 'retry_failed') {
        // Failed emails go back to drafts — they still need a Send click.
        $pdo->prepare("UPDATE email_messages SET status = 'draft', attempts = 0, last_error = NULL, next_attempt_at = NULL WHERE campaign_id = ? AND status = 'failed'")
            ->execute(array($id));
    } elseif ($action === 'delete') {
        $counts = campaign_counts($id);
        if ($counts['queued'] + $counts['sending'] + $counts['sent'] + $counts['failed'] + $counts['bounced'] > 0) {
            fail(409, 'This email has already been sent to some applicants, so it is kept for the record.');
        }
        $pdo->prepare('DELETE FROM email_campaigns WHERE id = ?')->execute(array($id));
    }
    audit($user['id'], $campaign['season_id'], null, 'email_' . $action, null, $campaign['name']);
    json_out(array('success' => true));
}

fail(400, 'Unknown action');
