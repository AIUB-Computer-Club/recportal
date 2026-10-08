<?php
// Reads the noreply mailbox over IMAP and marks bounced emails.
// Run by cron every 10 minutes (installed by scripts/remote-deploy.sh).
// Needs MAIL_IMAP_USER / MAIL_IMAP_PASSWORD in config.php; does nothing without them.
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
require __DIR__ . '/bootstrap.php';
require_once __DIR__ . '/mail/campaigns.php';
require_once __DIR__ . '/mail/bounce.php';

if (!defined('MAIL_IMAP_USER') || !defined('MAIL_IMAP_PASSWORD') || MAIL_IMAP_PASSWORD === '') exit(0);
if (!function_exists('imap_open')) {
    fwrite(STDERR, "PHP imap extension is not available\n");
    exit(1);
}
if (!defined('MAIL_IMAP_MAILBOX')) define('MAIL_IMAP_MAILBOX', '{localhost:993/imap/ssl/novalidate-cert}');

$lock = fopen(data_dir() . '/bounces.lock', 'c');
if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) exit(0);

$imap = @imap_open(MAIL_IMAP_MAILBOX . 'INBOX', MAIL_IMAP_USER, MAIL_IMAP_PASSWORD, 0, 1);
if (!$imap) {
    fwrite(STDERR, 'IMAP login failed: ' . imap_last_error() . "\n");
    exit(1);
}

// Folders to file processed mail into, so the inbox only holds what has not been looked at.
$existing = imap_list($imap, MAIL_IMAP_MAILBOX, '*') ?: array();
foreach (array('Bounces', 'Other') as $folder) {
    $full = MAIL_IMAP_MAILBOX . 'INBOX.' . $folder;
    if (!in_array($full, $existing, true)) @imap_createmailbox($imap, imap_utf7_encode($full));
}

$markBounced = db()->prepare(
    "UPDATE email_messages SET status = 'bounced', bounced_at = NOW(), bounce_reason = ?
     WHERE id = ? AND status IN ('sent', 'sending', 'queued')"
);
$campaignOf = db()->prepare('SELECT campaign_id FROM email_messages WHERE id = ?');

$bounced = 0;
$other = 0;
$uids = imap_search($imap, 'ALL', SE_UID) ?: array();
foreach ($uids as $uid) {
    $raw = imap_fetchheader($imap, $uid, FT_UID) . imap_body($imap, $uid, FT_UID | FT_PEEK);
    $result = parse_bounce($raw, MAIL_FROM_ADDRESS);
    if ($result) {
        $markBounced->execute(array($result['reason'], $result['messageId']));
        $campaignOf->execute(array($result['messageId']));
        $campaignId = $campaignOf->fetchColumn();
        if ($campaignId) auto_pause_on_bounces((int) $campaignId);
        imap_mail_move($imap, (string) $uid, 'INBOX.Bounces', CP_UID);
        $bounced++;
    } else {
        // Replies, auto-replies, delay warnings: kept for a human, out of the way.
        imap_mail_move($imap, (string) $uid, 'INBOX.Other', CP_UID);
        $other++;
    }
}
imap_expunge($imap);
imap_close($imap);

if ($bounced || $other) echo date('c') . " bounces: $bounced, other: $other\n";
flock($lock, LOCK_UN);
