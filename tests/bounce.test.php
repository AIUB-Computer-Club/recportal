<?php
// Unit tests for the bounce parser. Run: php tests/bounce.test.php
require __DIR__ . '/../backend/private/mail/bounce.php';

$from = 'noreply@recruitment.aiubcc.org';
$failures = 0;
function check($name, $ok, $extra = '') {
    global $failures;
    echo ($ok ? 'PASS' : 'FAIL') . "  bounce: $name" . ($ok ? '' : "  $extra") . "\n";
    if (!$ok) $failures++;
}
$load = function ($file) { return file_get_contents(__DIR__ . '/fixtures/' . $file); };

$r = parse_bounce($load('bounce-dsn.eml'), $from);
check('DSN matched by VERP address', $r && $r['messageId'] === 42, json_encode($r));
check('DSN reason from Diagnostic-Code (unfolded)', $r && strpos($r['reason'], '550-5.1.1 The email account that you tried to reach does not exist') === 0, json_encode($r));

$r = parse_bounce($load('bounce-exim.eml'), $from);
check('Exim bounce matched by header in returned copy', $r && $r['messageId'] === 77, json_encode($r));
check('Exim reason has SMTP error', $r && strpos($r['reason'], '550 5.1.1') !== false, json_encode($r));

check('delayed warning is not a bounce', parse_bounce($load('delayed.eml'), $from) === null);
check('applicant reply is not a bounce', parse_bounce($load('reply.eml'), $from) === null);
check('CRLF line endings work', (parse_bounce(str_replace("\n", "\r\n", $load('bounce-dsn.eml')), $from)['messageId'] ?? 0) === 42);

exit($failures ? 1 : 0);
