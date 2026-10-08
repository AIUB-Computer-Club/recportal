<?php
// {{Placeholder}} rendering for applicant emails.
// Placeholders match CSV headers and built-in fields, ignoring case, spaces and punctuation:
// {{Slot}}, {{ slot }} and {{SLOT}} are the same.

const STATUS_LABELS = array(
    'unreviewed' => 'Unreviewed',
    'interviewed' => 'Interviewed',
    'selected' => 'Selected',
    'hold' => 'On Hold',
    'rejected' => 'Rejected',
);

function placeholder_key($label) {
    return preg_replace('/[^a-z0-9]/', '', mb_strtolower((string) $label));
}

// "10 Oct 2026, 10:00 AM – 11:00 AM" / "Saturday, 10 October 2026" for a slot row (or '' when unknown).
function slot_time_text($startsAt, $endsAt) {
    if (!$startsAt) return '';
    $start = strtotime($startsAt);
    if ($start === false) return '';
    $text = date('j M Y, g:i A', $start);
    $end = $endsAt ? strtotime($endsAt) : false;
    if ($end !== false && $end > $start) $text .= ' – ' . (date('Y-m-d', $end) === date('Y-m-d', $start) ? date('g:i A', $end) : date('j M Y, g:i A', $end));
    return $text;
}

function slot_date_text($startsAt) {
    $start = $startsAt ? strtotime($startsAt) : false;
    return $start === false ? '' : date('l, j F Y', $start);
}

// Variables for one applicant: key => array(label, value).
// $data = parsed applicant (applicants.data), $raw = original CSV row (applicants.raw),
// $slot = the viva slot assigned in the portal (label, starts_at, ends_at, venue) or null.
function applicant_vars(array $data, array $raw, $seasonName, $status, $slot = null) {
    $vars = array();
    foreach ($raw as $header => $value) {
        $key = placeholder_key($header);
        if ($key !== '') $vars[$key] = array('label' => (string) $header, 'value' => trim((string) $value));
    }
    $builtIn = array(
        'Full Name' => isset($data['fullName']) ? $data['fullName'] : '',
        'First Name' => isset($data['firstName']) && $data['firstName'] !== '' ? $data['firstName'] : (isset($data['fullName']) ? strtok($data['fullName'], ' ') : ''),
        'Last Name' => isset($data['lastName']) ? $data['lastName'] : '',
        'Student ID' => isset($data['id']) ? $data['id'] : '',
        'Email' => isset($data['email']) ? $data['email'] : '',
        'Department' => isset($data['department']) ? $data['department'] : '',
        'Season' => (string) $seasonName,
        'Status' => array_key_exists((string) $status, STATUS_LABELS) ? STATUS_LABELS[$status] : 'Unreviewed',
    );
    // Built-ins win over CSV columns with the same name (e.g. "Email").
    foreach ($builtIn as $label => $value) {
        $vars[placeholder_key($label)] = array('label' => $label, 'value' => trim((string) $value));
    }

    // Slot placeholders: the portal's slot when one is assigned; otherwise a CSV column with the
    // same name (e.g. a PR sheet's "Slot" column); otherwise empty (that applicant is skipped).
    $slotValues = array(
        'Slot' => $slot ? $slot['label'] : null,
        'Slot Time' => $slot ? slot_time_text($slot['starts_at'], $slot['ends_at']) : null,
        'Slot Date' => $slot ? slot_date_text($slot['starts_at']) : null,
        'Venue' => $slot ? $slot['venue'] : null,
    );
    foreach ($slotValues as $label => $value) {
        $key = placeholder_key($label);
        if ($value !== null && trim((string) $value) !== '') {
            $vars[$key] = array('label' => $label, 'value' => trim((string) $value));
        } elseif (!isset($vars[$key])) {
            $vars[$key] = array('label' => $label, 'value' => '');
        }
    }
    return $vars;
}

function builtin_placeholder_labels() {
    return array('Full Name', 'First Name', 'Last Name', 'Student ID', 'Email', 'Department', 'Season', 'Status', 'Slot', 'Slot Time', 'Slot Date', 'Venue');
}

// Placeholders used in a text: list of array(raw text inside braces, key).
function used_placeholders($text) {
    preg_match_all('/\{\{\s*(.*?)\s*\}\}/u', (string) $text, $m);
    $out = array();
    foreach ($m[1] as $raw) {
        $out[placeholder_key($raw)] = $raw;
    }
    return $out;
}

// Returns array('text' => rendered, 'unknown' => [names], 'empty' => [names]).
function render_template($text, array $vars) {
    $unknown = array();
    $empty = array();
    $rendered = preg_replace_callback('/\{\{\s*(.*?)\s*\}\}/u', function ($m) use ($vars, &$unknown, &$empty) {
        $key = placeholder_key($m[1]);
        if (!isset($vars[$key])) {
            $unknown[$m[1]] = true;
            return $m[0];
        }
        if ($vars[$key]['value'] === '') $empty[$vars[$key]['label']] = true;
        return $vars[$key]['value'];
    }, (string) $text);
    return array('text' => $rendered, 'unknown' => array_keys($unknown), 'empty' => array_keys($empty));
}

// Plain text -> minimal, spam-filter-friendly HTML (no images, no remote resources).
function text_to_html($text) {
    $text = str_replace(array("\r\n", "\r"), "\n", trim((string) $text));
    $paragraphs = preg_split('/\n{2,}/', $text);
    $html = '';
    foreach ($paragraphs as $p) {
        $escaped = htmlspecialchars($p, ENT_QUOTES, 'UTF-8');
        $linked = preg_replace('~(https?://[^\s<]+[^\s<.,;:!?)\]])~i', '<a href="$1">$1</a>', $escaped);
        $html .= '<p style="margin:0 0 14px">' . nl2br($linked, false) . "</p>\n";
    }
    return "<!doctype html>\n<html><body style=\"margin:0;padding:16px\">\n"
        . "<div style=\"font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#1f2933;max-width:600px\">\n"
        . $html . "</div>\n</body></html>\n";
}
