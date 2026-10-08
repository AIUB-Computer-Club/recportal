<?php
// Sends queued emails slowly, so recipients' mail servers see a trickle, not a burst.
// Run by cron every minute (installed by scripts/remote-deploy.sh):
//   * * * * * php .../private/send-mail.php
// Only messages in status "queued" of a campaign in status "sending" are sent; drafts never are.
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
require __DIR__ . '/bootstrap.php';
require_once __DIR__ . '/mail/campaigns.php';

if (!defined('MAIL_PER_MINUTE')) define('MAIL_PER_MINUTE', 3);
if (!defined('MAIL_MIN_GAP_SECONDS')) define('MAIL_MIN_GAP_SECONDS', 10);
if (!defined('MAIL_MAX_GAP_SECONDS')) define('MAIL_MAX_GAP_SECONDS', 25);
const MAX_ATTEMPTS = 3;
const RETRY_DELAYS_MINUTES = array(5, 15, 60);
const RUN_SECONDS = 55; // finish before cron starts the next run

$lock = fopen(data_dir() . '/mail.lock', 'c');
if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) exit(0); // previous run still busy

$pdo = db();
$started = time();

// A message stuck in "sending" means a run died mid-send. It may or may not have gone out,
// so it is marked failed (never resent automatically) and shown for the admin to decide.
$pdo->exec("UPDATE email_messages SET status = 'failed', last_error = 'Interrupted while sending; it may or may not have been delivered. Use Retry only if needed.'
            WHERE status = 'sending' AND queued_at < (NOW() - INTERVAL 10 MINUTE)");

$claim = $pdo->prepare("UPDATE email_messages SET status = 'sending', attempts = attempts + 1 WHERE id = ? AND status = 'queued'");
$sent = 0;
$touchedCampaigns = array();

while ($sent < MAIL_PER_MINUTE && time() - $started < RUN_SECONDS) {
    $next = $pdo->query(
        "SELECT m.id, m.campaign_id, m.to_email, m.to_name, m.subject, m.body, m.attempts
         FROM email_messages m JOIN email_campaigns c ON c.id = m.campaign_id
         WHERE m.status = 'queued' AND c.status = 'sending' AND (m.next_attempt_at IS NULL OR m.next_attempt_at <= NOW())
         ORDER BY m.queued_at, m.id LIMIT 1"
    )->fetch();
    if (!$next) break;

    $claim->execute(array($next['id']));
    if ($claim->rowCount() === 0) continue; // someone else changed it (e.g. cancelled)
    $attempt = (int) $next['attempts'] + 1;
    $touchedCampaigns[(int) $next['campaign_id']] = true;

    list($ok, $messageId, $error) = send_mail($next);
    if ($ok) {
        $pdo->prepare("UPDATE email_messages SET status = 'sent', sent_at = NOW(), message_id = ?, last_error = NULL WHERE id = ?")
            ->execute(array($messageId, $next['id']));
    } elseif ($attempt >= MAX_ATTEMPTS) {
        $pdo->prepare("UPDATE email_messages SET status = 'failed', last_error = ? WHERE id = ?")
            ->execute(array(mb_substr((string) $error, 0, 500), $next['id']));
    } else {
        $delay = RETRY_DELAYS_MINUTES[min($attempt - 1, count(RETRY_DELAYS_MINUTES) - 1)];
        $pdo->prepare("UPDATE email_messages SET status = 'queued', last_error = ?, next_attempt_at = NOW() + INTERVAL $delay MINUTE WHERE id = ?")
            ->execute(array(mb_substr((string) $error, 0, 500), $next['id']));
    }
    $sent++;

    if (auto_pause_on_bounces((int) $next['campaign_id'])) continue;

    // Random spacing between emails within the minute.
    if ($sent < MAIL_PER_MINUTE && MAIL_MAX_GAP_SECONDS > 0) {
        $gap = random_int(MAIL_MIN_GAP_SECONDS, MAIL_MAX_GAP_SECONDS);
        if (time() - $started + $gap >= RUN_SECONDS) break;
        sleep($gap);
    }
}

// Campaigns with nothing left to send go back to idle (still open for late additions).
$pdo->exec("UPDATE email_campaigns c SET c.status = 'idle'
            WHERE c.status = 'sending'
              AND NOT EXISTS (SELECT 1 FROM email_messages m WHERE m.campaign_id = c.id AND m.status IN ('queued', 'sending'))");

if ($sent > 0) echo date('c') . " sent/attempted $sent email(s)\n";
flock($lock, LOCK_UN);
