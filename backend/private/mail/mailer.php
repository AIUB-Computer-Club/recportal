<?php
// Sends one email through PHP mail() — the same path the WordPress site (Forminator) uses —
// so the server's Exim signs it with DKIM and relays it like every other club email.
//
// Bounce matching uses VERP: the envelope sender is noreply+m<ID>@domain, so a bounce for
// email #ID comes back addressed to exactly that address (plus-addressing lands it in the
// noreply mailbox) and check-bounces.php can mark the right row.

require_once __DIR__ . '/template.php';

if (!defined('MAIL_FROM_ADDRESS')) define('MAIL_FROM_ADDRESS', 'noreply@recruitment.aiubcc.org');
if (!defined('MAIL_FROM_NAME')) define('MAIL_FROM_NAME', 'AIUB Computer Club');
if (!defined('MAIL_TRANSPORT')) define('MAIL_TRANSPORT', 'mail'); // 'mail' or 'log' (tests)

function mail_domain() {
    return substr(strrchr(MAIL_FROM_ADDRESS, '@'), 1);
}

function verp_address($messageId) {
    $local = strstr(MAIL_FROM_ADDRESS, '@', true);
    return $local . '+m' . (int) $messageId . '@' . mail_domain();
}

function encode_header_text($text) {
    $text = trim(preg_replace('/[\r\n]+/', ' ', (string) $text));
    return preg_match('/[^\x20-\x7E]/', $text) ? mb_encode_mimeheader($text, 'UTF-8', 'B', "\r\n") : $text;
}

function format_address($email, $name) {
    $name = trim((string) $name);
    if ($name === '') return $email;
    if (!preg_match('/[^\x20-\x7E]/', $name)) {
        return '"' . addcslashes($name, '"\\') . '" <' . $email . '>';
    }
    return encode_header_text($name) . ' <' . $email . '>';
}

function is_valid_email($email) {
    return filter_var($email, FILTER_VALIDATE_EMAIL) !== false && !preg_match('/[\r\n]/', $email);
}

// $msg: id, to_email, to_name, subject, body. Returns array(ok, messageIdHeader, error).
function send_mail(array $msg) {
    $id = (int) $msg['id'];
    if (!is_valid_email($msg['to_email'])) return array(false, null, 'Invalid recipient address');

    $domain = mail_domain();
    $messageId = '<rp-' . $id . '.' . bin2hex(random_bytes(6)) . '@' . $domain . '>';
    $boundary = 'rp_' . bin2hex(random_bytes(12));
    $eol = "\r\n";

    $text = str_replace(array("\r\n", "\r"), "\n", (string) $msg['body']);
    $textPart = quoted_printable_encode(str_replace("\n", $eol, $text));
    $htmlPart = quoted_printable_encode(str_replace("\n", $eol, text_to_html($text)));

    $headers = array(
        'From: ' . format_address(MAIL_FROM_ADDRESS, MAIL_FROM_NAME),
        'Message-ID: ' . $messageId,
        'Date: ' . date('r'),
        'MIME-Version: 1.0',
        'Content-Type: multipart/alternative; boundary="' . $boundary . '"',
        'X-RecPortal-Message: ' . $id,
    );

    $body = '--' . $boundary . $eol
        . 'Content-Type: text/plain; charset=UTF-8' . $eol
        . 'Content-Transfer-Encoding: quoted-printable' . $eol . $eol
        . $textPart . $eol . $eol
        . '--' . $boundary . $eol
        . 'Content-Type: text/html; charset=UTF-8' . $eol
        . 'Content-Transfer-Encoding: quoted-printable' . $eol . $eol
        . $htmlPart . $eol . $eol
        . '--' . $boundary . '--' . $eol;

    $to = format_address($msg['to_email'], isset($msg['to_name']) ? $msg['to_name'] : '');
    $subject = encode_header_text($msg['subject']);
    $envelope = verp_address($id);

    if (MAIL_TRANSPORT === 'log') {
        $file = data_dir('mail-log') . '/' . $id . '.eml';
        $raw = 'X-Envelope-From: ' . $envelope . $eol . 'To: ' . $to . $eol . 'Subject: ' . $subject . $eol
            . implode($eol, $headers) . $eol . $eol . $body;
        $ok = file_put_contents($file, $raw) !== false;
        return array($ok, $messageId, $ok ? null : 'Could not write mail log');
    }

    $ok = mail($to, $subject, $body, implode($eol, $headers), '-f' . $envelope);
    if (!$ok) {
        $last = error_get_last();
        return array(false, null, 'mail() failed' . ($last ? ': ' . $last['message'] : ''));
    }
    return array(true, $messageId, null);
}
