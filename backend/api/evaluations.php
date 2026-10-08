<?php
require_once __DIR__ . '/config.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');

try {
    $pdo = new PDO('mysql:host=' . DB_HOST . ';dbname=' . DB_NAME . ';charset=utf8mb4', DB_USER, DB_PASSWORD, array(PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC));

    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        $rows = $pdo->query('SELECT applicant_id, status, note FROM evaluations')->fetchAll();
        $result = array('statuses' => array(), 'notes' => array());
        foreach ($rows as $row) {
            $result['statuses'][$row['applicant_id']] = $row['status'];
            $result['notes'][$row['applicant_id']] = $row['note'];
        }
        echo json_encode($result);
        exit;
    }

    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        http_response_code(405);
        echo json_encode(array('error' => 'Method not allowed'));
        exit;
    }

    $payload = json_decode(file_get_contents('php://input'), true);
    if (!is_array($payload)) throw new Exception('Invalid JSON body');

    if (!empty($payload['clearAll'])) {
        $pdo->exec('DELETE FROM evaluations');
    } elseif (!empty($payload['applicantId'])) {
        $id = (string) $payload['applicantId'];
        $existing = $pdo->prepare('SELECT status, note FROM evaluations WHERE applicant_id = ?');
        $existing->execute(array($id));
        $current = $existing->fetch() ?: array('status' => 'unreviewed', 'note' => '');
        $status = array_key_exists('status', $payload) ? (string) $payload['status'] : $current['status'];
        $note = array_key_exists('note', $payload) ? (string) $payload['note'] : $current['note'];
        $save = $pdo->prepare('INSERT INTO evaluations (applicant_id, status, note) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE status = VALUES(status), note = VALUES(note)');
        $save->execute(array($id, $status, $note));
    }

    echo json_encode(array('success' => true));
} catch (Throwable $error) {
    http_response_code(500);
    echo json_encode(array('error' => 'Database error', 'details' => $error->getMessage()));
}
?>
