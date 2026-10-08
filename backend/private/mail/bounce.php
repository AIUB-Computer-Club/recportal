<?php
// Recognises delivery-failure reports ("bounces") and finds which email they belong to.
// Returns array('messageId' => int, 'reason' => string) for a permanent failure, otherwise null
// (normal replies, out-of-office notices and "delayed" warnings are not bounces).

function parse_bounce($raw, $fromAddress) {
    $raw = str_replace(array("\r\n", "\r"), "\n", (string) $raw);
    $headerEnd = strpos($raw, "\n\n");
    $headers = $headerEnd === false ? $raw : substr($raw, 0, $headerEnd);
    // Unfold continued header lines.
    $headers = preg_replace("/\n[ \t]+/", ' ', $headers);

    $isReport = (bool) preg_match('/^Content-Type:\s*multipart\/report;.*report-type="?delivery-status/im', $headers);
    $fromDaemon = (bool) preg_match('/^From:.*\b(mailer-daemon|postmaster|mail delivery)/im', $headers);
    $bounceSubject = (bool) preg_match('/^Subject:.*(undeliver|delivery status notification \(failure\)|mail delivery failed|returned mail|delivery failure|failure notice)/im', $headers);
    if (!$isReport && !$fromDaemon && !$bounceSubject) return null;

    // A "delayed" notice without any failed recipient is only a warning.
    $failedAction = (bool) preg_match('/^Action:\s*failed/im', $raw);
    $delayed = (bool) preg_match('/^Action:\s*delayed/im', $raw) || preg_match('/^Subject:.*(delayed|warning)/im', $headers);
    if ($delayed && !$failedAction) return null;

    // 1) VERP envelope address noreply+m<ID>@domain anywhere in the headers.
    $local = preg_quote(strstr($fromAddress, '@', true), '/');
    $domain = preg_quote(substr(strrchr($fromAddress, '@'), 1), '/');
    $id = null;
    if (preg_match('/' . $local . '\+m(\d+)@' . $domain . '/i', $headers, $m)) {
        $id = (int) $m[1];
    } elseif (preg_match('/X-RecPortal-Message:\s*(\d+)/i', $raw, $m)) {
        // 2) Our header inside the returned copy of the original message.
        $id = (int) $m[1];
    }
    if (!$id) return null;

    $reason = '';
    if (preg_match('/^Diagnostic-Code:\s*(?:smtp;\s*)?(.+(?:\n[ \t]+.+)*)/im', $raw, $m)) {
        $reason = $m[1];
    } elseif (preg_match('/^\s*(?:host .*?)?said:\s*(.+)$/im', $raw, $m)) {
        $reason = $m[1];
    } elseif (preg_match('/\b(5\d\d[ -]\d\.\d+\.\d+.*)$/m', $raw, $m)) {
        $reason = $m[1];
    } elseif (preg_match('/^Status:\s*(5\.\d+\.\d+)/im', $raw, $m)) {
        $reason = 'Status ' . $m[1];
    } else {
        $reason = 'Delivery failed';
    }
    $reason = trim(preg_replace('/\s+/', ' ', $reason));

    return array('messageId' => $id, 'reason' => mb_substr($reason, 0, 500));
}
