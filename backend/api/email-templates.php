<?php
// Reusable email texts with {{placeholders}} (super admin and PR).
require __DIR__ . '/_init.php';

$user = require_user(array('super_admin', 'pr'));
$pdo = db();

function template_out($row) {
    return array(
        'id' => (int) $row['id'],
        'name' => $row['name'],
        'subject' => $row['subject'],
        'body' => $row['body'],
        'updatedAt' => $row['updated_at'],
    );
}

function validated_template($body) {
    $name = trim(isset($body['name']) ? (string) $body['name'] : '');
    $subject = trim(isset($body['subject']) ? (string) $body['subject'] : '');
    $text = isset($body['body']) ? str_replace("\r\n", "\n", (string) $body['body']) : '';
    if ($name === '' || mb_strlen($name) > 100) fail(422, 'Template name is required (max 100 characters).');
    if ($subject === '' || mb_strlen($subject) > 200) fail(422, 'Subject is required (max 200 characters).');
    if (trim($text) === '' || mb_strlen($text) > 20000) fail(422, 'Body is required (max 20,000 characters).');
    return array($name, $subject, $text);
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $rows = $pdo->query('SELECT * FROM email_templates ORDER BY name')->fetchAll();
    json_out(array('templates' => array_map('template_out', $rows)));
}

require_method('POST');
$body = read_json();
$action = isset($body['action']) ? $body['action'] : '';

if ($action === 'create') {
    list($name, $subject, $text) = validated_template($body);
    $pdo->prepare('INSERT INTO email_templates (name, subject, body, created_by) VALUES (?, ?, ?, ?)')
        ->execute(array($name, $subject, $text, $user['id']));
    $id = (int) $pdo->lastInsertId();
    audit($user['id'], null, null, 'email_template_create', null, $name);
    json_out(array('success' => true, 'id' => $id));
}

if ($action === 'update' || $action === 'delete') {
    $stmt = $pdo->prepare('SELECT * FROM email_templates WHERE id = ?');
    $stmt->execute(array(isset($body['id']) ? (int) $body['id'] : 0));
    $existing = $stmt->fetch();
    if (!$existing) fail(404, 'Template not found');

    if ($action === 'update') {
        list($name, $subject, $text) = validated_template($body);
        $pdo->prepare('UPDATE email_templates SET name = ?, subject = ?, body = ? WHERE id = ?')
            ->execute(array($name, $subject, $text, $existing['id']));
        audit($user['id'], null, null, 'email_template_update', $existing['name'], $name);
    } else {
        // Campaigns keep their own copy of the text, so deleting a template never changes sent mail.
        $pdo->prepare('DELETE FROM email_templates WHERE id = ?')->execute(array($existing['id']));
        audit($user['id'], null, null, 'email_template_delete', $existing['name'], null);
    }
    json_out(array('success' => true));
}

fail(400, 'Unknown action');
