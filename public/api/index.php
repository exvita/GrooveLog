<?php
/**
 * GrooveLog PHP API Proxy for Bluehost / Apache Shared Hosting
 * Compatible with PHP 7.4 - 8.3 (uses cURL + JSON, zero Composer dependencies).
 */

@set_time_limit(60);
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, X-Gemini-Api-Key, X-Gemini-Model, X-AI-Provider, X-AI-Base-Url, X-AI-Model, X-AI-Api-Key, X-AI-Safety-Id');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if (file_exists(__DIR__ . '/config.php')) {
    require_once __DIR__ . '/config.php';
}

define('PRIMARY_MODEL_ID', 'gemini-3.5-flash-lite');
define('FALLBACK_MODEL_ID', 'gemini-3.1-flash-lite');

function sendJson($data, int $status = 200): void {
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function getHeaderValue(string $headerName): string {
    $serverKey = 'HTTP_' . strtoupper(str_replace('-', '_', $headerName));
    if (!empty($_SERVER[$serverKey])) {
        return trim((string) $_SERVER[$serverKey]);
    }
    if (function_exists('getallheaders')) {
        $headers = getallheaders();
        if (is_array($headers)) {
            $target = strtolower($headerName);
            foreach ($headers as $name => $val) {
                if (strtolower((string) $name) === $target && is_string($val)) {
                    return trim($val);
                }
            }
        }
    }
    return '';
}

function getHeaderApiKey(): string {
    return getHeaderValue('x-gemini-api-key');
}

function getHeaderGeminiModel(): string {
    $m = getHeaderValue('x-gemini-model');
    return $m !== '' ? $m : PRIMARY_MODEL_ID;
}

function getExternalAiConfig(): ?array {
    $provider = strtolower(getHeaderValue('x-ai-provider'));
    $apiKey = getHeaderValue('x-ai-api-key');
    $baseUrl = rtrim(getHeaderValue('x-ai-base-url'), '/');
    $model = getHeaderValue('x-ai-model');
    $safetyId = substr(getHeaderValue('x-ai-safety-id'), 0, 128);

    if (($provider !== 'openai_compatible' && $provider !== 'anthropic') || $apiKey === '' || $baseUrl === '' || $model === '') {
        return null;
    }
    return [
        'provider' => $provider,
        'apiKey' => $apiKey,
        'baseUrl' => $baseUrl,
        'model' => $model,
        'safetyId' => $safetyId,
    ];
}

function getApiKey(): string {
    $headerKey = getHeaderApiKey();
    if ($headerKey !== '') {
        return $headerKey;
    }
    $key = '';
    if (defined('GEMINI_API_KEY')) {
        $key = trim((string) GEMINI_API_KEY);
    }
    if ($key === '' || $key === '在此处替换为你的_GEMINI_API_KEY') {
        $envKey = getenv('GEMINI_API_KEY');
        if ($envKey !== false) {
            $key = trim((string) $envKey);
        }
    }
    if ($key === '' || $key === '在此处替换为你的_GEMINI_API_KEY') {
        sendJson([
            'error' => 'GEMINI_API_KEY 未配置：请在设置页「API 接口」填入你自己的 API Key，或在空间的 /api/config.php 中配置服务端密钥。'
        ], 500);
    }
    return $key;
}

function getJsonBody(): array {
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function hasCorruptedText($value): bool {
    if (!is_string($value)) {
        return false;
    }
    return preg_match('/WAIT!|Do NOT include|```/i', $value) === 1;
}

function stripThinkingBlocks(string $raw): string {
    $text = trim((string) preg_replace('/<think>[\s\S]*?<\/think>/i', '', $raw));
    if (stripos($text, '<think>') !== false) {
        $bracePos = strpos($text, '{');
        if ($bracePos !== false) {
            $text = substr($text, $bracePos);
        } else {
            $text = trim((string) preg_replace('/<think>[\s\S]*/i', '', $text));
        }
    }
    return $text;
}

function parseModelJson(?string $rawText): array {
    $cleaned = stripThinkingBlocks((string) $rawText);
    $cleaned = preg_replace('/^```(?:json)?\s*/i', '', $cleaned);
    $cleaned = preg_replace('/\s*```$/i', '', $cleaned);
    $cleaned = trim((string) $cleaned);
    if ($cleaned === '') {
        return [];
    }
    $decoded = json_decode($cleaned, true);
    if (is_array($decoded)) {
        return $decoded;
    }
    $start = strpos($cleaned, '{');
    $end = strrpos($cleaned, '}');
    if ($start !== false && $end !== false && $end > $start) {
        $slice = substr($cleaned, $start, $end - $start + 1);
        $decoded2 = json_decode($slice, true);
        if (is_array($decoded2)) {
            return $decoded2;
        }
    }
    throw new Exception('AI 返回格式解析失败，请点击重试。', 502);
}

function extractApiError(string $rawMsg, int $httpCode = 500): array {
    if (strpos($rawMsg, 'GEMINI_API_KEY') !== false) {
        return [500, $rawMsg];
    }
    if ($httpCode === 403 || strpos($rawMsg, 'PERMISSION_DENIED') !== false || strpos($rawMsg, 'API_KEY_INVALID') !== false) {
        return [403, 'API 密钥无效或权限不足，请检查 /api/config.php 中的 GEMINI_API_KEY。'];
    }
    if ($httpCode === 429 || strpos($rawMsg, '429') !== false || strpos($rawMsg, 'RESOURCE_EXHAUSTED') !== false) {
        return [429, '请求过于频繁或已达当前 API 配额上限（429）。请等待约 30 秒后重试，或在 Google AI Studio 为该 Key 绑定计费以提升配额。'];
    }
    if ($httpCode === 503 || strpos($rawMsg, '503') !== false || strpos($rawMsg, 'UNAVAILABLE') !== false || strpos($rawMsg, 'high demand') !== false) {
        return [503, 'AI 模型当前处于临时访问高峰（503 服务繁忙），通常几秒后即可恢复，请点击重试。'];
    }
    return [$httpCode >= 400 ? $httpCode : 500, $rawMsg !== '' ? $rawMsg : 'AI 服务暂时不可用，请稍后重试。'];
}

function httpPostJson(string $url, array $headers, array $body, int $timeoutSec = 45): array {
    $ch = curl_init($url);
    $payload = json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => $payload,
        CURLOPT_HTTPHEADER => $headers,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => $timeoutSec,
        CURLOPT_CONNECTTIMEOUT => 10,
    ]);
    $response = curl_exec($ch);
    $errno = curl_errno($ch);
    $err = curl_error($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    return [
        'status' => $status,
        'body' => $response === false ? '' : (string) $response,
        'errno' => $errno,
        'error' => $err,
    ];
}

function httpMultiGet(array $requests, int $timeoutSec = 5): array {
    if (empty($requests)) {
        return [];
    }
    $mh = curl_multi_init();
    $handles = [];
    foreach ($requests as $key => $req) {
        $url = is_array($req) ? $req['url'] : $req;
        $headers = (is_array($req) && isset($req['headers'])) ? $req['headers'] : ['User-Agent: GrooveLog/1.0'];
        $method = (is_array($req) && isset($req['method'])) ? $req['method'] : 'GET';

        $ch = curl_init($url);
        $opts = [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_MAXREDIRS => 4,
            CURLOPT_TIMEOUT => $timeoutSec,
            CURLOPT_CONNECTTIMEOUT => 4,
            CURLOPT_HTTPHEADER => $headers,
        ];
        if ($method === 'HEAD') {
            $opts[CURLOPT_NOBODY] = true;
        }
        curl_setopt_array($ch, $opts);
        curl_multi_add_handle($mh, $ch);
        $handles[$key] = $ch;
    }

    $active = null;
    do {
        $mrc = curl_multi_exec($mh, $active);
        if ($active) {
            curl_multi_select($mh, 0.2);
        }
    } while ($active && $mrc === CURLM_OK);

    $results = [];
    foreach ($handles as $key => $ch) {
        $body = curl_multi_getcontent($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $contentType = (string) curl_getinfo($ch, CURLINFO_CONTENT_TYPE);
        $effectiveUrl = (string) curl_getinfo($ch, CURLINFO_EFFECTIVE_URL);
        $results[$key] = [
            'status' => $status,
            'body' => $body === null ? '' : (string) $body,
            'contentType' => $contentType,
            'effectiveUrl' => $effectiveUrl,
        ];
        curl_multi_remove_handle($mh, $ch);
        curl_close($ch);
    }
    curl_multi_close($mh);
    return $results;
}

function callGeminiWithRetry(string $apiKey, string $model, array $payload, int $maxAttempts = 3, int $timeoutSec = 26): array {
    $candidates = [$model];
    if ($model !== PRIMARY_MODEL_ID && $model !== FALLBACK_MODEL_ID) {
        $candidates[] = PRIMARY_MODEL_ID;
    }
    if (!in_array(FALLBACK_MODEL_ID, $candidates, true)) {
        $candidates[] = FALLBACK_MODEL_ID;
    }
    $modelIdx = 0;
    $lastMessage = 'AI 服务暂时不可用，请稍后重试。';
    $lastStatus = 500;

    for ($attempt = 1; $attempt <= $maxAttempts; $attempt++) {
        $activeModel = $candidates[min($modelIdx, count($candidates) - 1)];
        $activePayload = $payload;
        if ($activeModel === FALLBACK_MODEL_ID && isset($activePayload['generationConfig']['thinkingConfig'])) {
            unset($activePayload['generationConfig']['thinkingConfig']);
        }

        $url = 'https://generativelanguage.googleapis.com/v1beta/models/' . rawurlencode($activeModel) . ':generateContent';
        $res = httpPostJson($url, [
            'Content-Type: application/json',
            'x-goog-api-key: ' . $apiKey,
            'User-Agent: aistudio-build',
        ], $activePayload, $timeoutSec);

        if ($res['errno'] === 0 && $res['status'] >= 200 && $res['status'] < 300) {
            $json = json_decode($res['body'], true);
            $parts = $json['candidates'][0]['content']['parts'] ?? [];
            $text = '';
            foreach ($parts as $part) {
                if (!is_array($part)) continue;
                if (!empty($part['thought'])) continue;
                if (isset($part['text']) && is_string($part['text'])) {
                    $text .= $part['text'];
                }
            }
            return ['text' => $text];
        }

        $errBody = json_decode($res['body'], true);
        $rawErrMsg = $errBody['error']['message'] ?? ($res['error'] ?: $res['body']);
        $lastStatus = $res['status'] > 0 ? $res['status'] : ($res['errno'] === 28 ? 504 : 500);
        $lastMessage = is_string($rawErrMsg) ? $rawErrMsg : 'AI 请求失败';

        $isQuota = ($lastStatus === 429 || strpos($lastMessage, 'RESOURCE_EXHAUSTED') !== false || strpos($lastMessage, '429') !== false);
        $isUnavailable = (
            $lastStatus === 404 ||
            strpos($lastMessage, 'NOT_FOUND') !== false ||
            strpos($lastMessage, 'is not found') !== false ||
            strpos($lastMessage, 'not supported') !== false ||
            strpos($lastMessage, 'INVALID_ARGUMENT') !== false
        );
        $isTransient = (
            $res['errno'] !== 0 ||
            $lastStatus === 503 ||
            $lastStatus === 504 ||
            strpos($lastMessage, 'UNAVAILABLE') !== false ||
            strpos($lastMessage, 'high demand') !== false
        );

        if (($isQuota || $isUnavailable || $isTransient) && $modelIdx < count($candidates) - 1) {
            $modelIdx++;
            usleep($isUnavailable ? 200000 : 700000);
            continue;
        }

        if ((!$isTransient && !$isQuota) || $attempt === $maxAttempts) {
            [$status, $friendly] = extractApiError($lastMessage, $lastStatus);
            throw new Exception($friendly, $status);
        }

        $delayUs = $isQuota ? (1200000 * $attempt) : (700000 * $attempt);
        usleep($delayUs);
    }

    [$status, $friendly] = extractApiError($lastMessage, $lastStatus);
    throw new Exception($friendly, $status);
}

function parseFlexibleJson(string $rawText): array {
    $cleaned = stripThinkingBlocks($rawText);
    $cleaned = preg_replace('/^```(?:json)?\s*/i', '', $cleaned);
    $cleaned = preg_replace('/\s*```$/i', '', $cleaned);
    $cleaned = trim((string) $cleaned);
    $decoded = json_decode($cleaned, true);
    if (is_array($decoded)) {
        return $decoded;
    }
    $start = strpos($cleaned, '{');
    $end = strrpos($cleaned, '}');
    if ($start !== false && $end !== false && $end > $start) {
        $slice = substr($cleaned, $start, $end - $start + 1);
        $decoded2 = json_decode($slice, true);
        if (is_array($decoded2)) {
            return $decoded2;
        }
    }
    throw new Exception('AI 返回 JSON 格式解析失败，请点击重试。', 502);
}

function callExternalAiForJson(array $ext, string $systemInstruction, array $parts, string $schemaExample): array {
    $fullSystem = $systemInstruction . "\n必须只输出严格合法的纯 JSON 对象，禁止输出 markdown 代码块（```）或多余说明。参考格式：\n" . $schemaExample;

    if ($ext['provider'] === 'anthropic') {
        $base = rtrim($ext['baseUrl'], '/');
        $endpoint = substr($base, -9) === '/messages' ? $base : ($base . '/messages');
        $contentBlocks = [];
        foreach ($parts as $p) {
            if (isset($p['text']) && is_string($p['text'])) {
                $contentBlocks[] = ['type' => 'text', 'text' => $p['text']];
            } elseif (isset($p['inlineData']['data'])) {
                $contentBlocks[] = [
                    'type' => 'image',
                    'source' => [
                        'type' => 'base64',
                        'media_type' => $p['inlineData']['mimeType'] ?? 'image/jpeg',
                        'data' => $p['inlineData']['data'],
                    ],
                ];
            }
        }
        $res = httpPostJson($endpoint, [
            'Content-Type: application/json',
            'x-api-key: ' . $ext['apiKey'],
            'anthropic-version: 2023-06-01',
        ], [
            'model' => $ext['model'],
            'max_tokens' => 4096,
            'system' => $fullSystem,
            'messages' => [['role' => 'user', 'content' => $contentBlocks]],
        ], 26);
        if ($res['errno'] !== 0 || $res['status'] < 200 || $res['status'] >= 300) {
            $errJson = json_decode($res['body'], true);
            $msg = $errJson['error']['message'] ?? ($res['error'] ?: ('Anthropic 接口请求失败 HTTP ' . $res['status']));
            throw new Exception((string) $msg, $res['status'] >= 400 ? $res['status'] : 502);
        }
        $json = json_decode($res['body'], true);
        $text = '';
        foreach ($json['content'] ?? [] as $blk) {
            if (($blk['type'] ?? '') === 'text' && isset($blk['text'])) {
                $text .= $blk['text'];
            }
        }
        return parseFlexibleJson($text);
    }

    $base = rtrim($ext['baseUrl'], '/');
    $endpoint = substr($base, -17) === '/chat/completions' ? $base : ($base . '/chat/completions');
    $userContent = [];
    foreach ($parts as $p) {
        if (isset($p['text']) && is_string($p['text'])) {
            $userContent[] = ['type' => 'text', 'text' => $p['text']];
        } elseif (isset($p['inlineData']['data'])) {
            $mime = $p['inlineData']['mimeType'] ?? 'image/jpeg';
            $userContent[] = [
                'type' => 'image_url',
                'image_url' => ['url' => 'data:' . $mime . ';base64,' . $p['inlineData']['data']],
            ];
        }
    }
    $body = [
        'model' => $ext['model'],
        'messages' => [
            ['role' => 'system', 'content' => $fullSystem],
            ['role' => 'user', 'content' => $userContent],
        ],
        'temperature' => 0.3,
        'response_format' => ['type' => 'json_object'],
    ];
    if (stripos($base, 'kado.so') !== false) {
        $safetyId = isset($ext['safetyId']) && $ext['safetyId'] !== '' ? $ext['safetyId'] : 'usr_groovelog_stable_default';
        $body['safety_identifier'] = $safetyId;
    }
    $res = httpPostJson($endpoint, [
        'Content-Type: application/json',
        'Authorization: Bearer ' . $ext['apiKey'],
    ], $body, 26);

    if ($res['errno'] === 0 && $res['status'] === 400 && preg_match('/response_format|json_object|structured_outputs/i', $res['body']) === 1) {
        unset($body['response_format']);
        $res = httpPostJson($endpoint, [
            'Content-Type: application/json',
            'Authorization: Bearer ' . $ext['apiKey'],
        ], $body, 26);
    }

    if ($res['errno'] !== 0 || $res['status'] < 200 || $res['status'] >= 300) {
        $errJson = json_decode($res['body'], true);
        $msg = $errJson['error']['message'] ?? ($errJson['message'] ?? ($res['error'] ?: ('接口请求失败 HTTP ' . $res['status'])));
        throw new Exception((string) $msg, $res['status'] >= 400 ? $res['status'] : 502);
    }
    $json = json_decode($res['body'], true);
    $content = $json['choices'][0]['message']['content'] ?? '';
    if (is_array($content)) {
        $joined = '';
        foreach ($content as $item) {
            if (is_array($item) && isset($item['text'])) $joined .= $item['text'];
        }
        $content = $joined;
    }
    return parseFlexibleJson((string) $content);
}

/* ==================== Official Cover Matching Helpers ==================== */

function cleanSearchTerm(?string $value): string {
    if ($value === null || $value === '') return '';
    $s = preg_replace('/\([^)]*[\x{4e00}-\x{9fff}]+[^)]*\)/u', ' ', $value);
    $s = preg_replace('/（[^）]*）/u', ' ', $s);
    $s = preg_replace('/\[[^\]]*\]/u', ' ', $s);
    $s = preg_replace('/\b(deluxe|remastered|anniversary edition|reissue|lp|vinyl|mono|stereo)\b/i', ' ', $s);
    $s = preg_replace('/\s+/u', ' ', $s);
    return trim((string) $s);
}

function normalizeForMatch(string $value): string {
    $s = mb_strtolower($value, 'UTF-8');
    $s = preg_replace('/[^\p{L}\p{N}\s]/u', ' ', $s);
    $s = preg_replace('/\s+/u', ' ', $s);
    return trim((string) $s);
}

function tokenizeForMatch(string $value): array {
    $norm = normalizeForMatch($value);
    if ($norm === '') return [];
    return array_values(array_filter(explode(' ', $norm), function ($t) {
        return $t !== '';
    }));
}

function computeTextOverlapScore(string $query, string $candidate): int {
    $qNorm = normalizeForMatch($query);
    $cNorm = normalizeForMatch($candidate);
    if ($qNorm === '' || $cNorm === '') return 0;
    if ($qNorm === $cNorm) return 100;
    if (mb_strpos($cNorm, $qNorm, 0, 'UTF-8') !== false || mb_strpos($qNorm, $cNorm, 0, 'UTF-8') !== false) {
        return 75;
    }

    $qTokens = tokenizeForMatch($query);
    $cTokens = array_flip(tokenizeForMatch($candidate));
    if (empty($qTokens) || empty($cTokens)) return 0;

    $hits = 0;
    foreach ($qTokens as $token) {
        if (isset($cTokens[$token])) {
            $hits++;
        }
    }
    return (int) round(($hits / count($qTokens)) * 65);
}

function isVariousArtistsQuery(?string $artist): bool {
    if ($artist === null || $artist === '') return false;
    $lower = mb_strtolower($artist, 'UTF-8');
    return (
        strpos($lower, 'various') !== false ||
        $lower === 'va' ||
        $lower === 'v.a.' ||
        mb_strpos($lower, '群星', 0, 'UTF-8') !== false ||
        mb_strpos($lower, '合辑', 0, 'UTF-8') !== false
    );
}

function scoreAlbumCandidate(array $query, string $candTitle, string $candArtist, string $candYear = '', bool $allowCrossArtist = false): int {
    $cleanTitle = cleanSearchTerm($query['title'] ?? '');
    if ($cleanTitle === '') $cleanTitle = (string) ($query['title'] ?? '');
    $cleanArtist = cleanSearchTerm($query['artist'] ?? '');

    $titleScore = computeTextOverlapScore($cleanTitle, $candTitle);
    if ($titleScore < 30) {
        return 0;
    }

    $total = (int) round($titleScore * 1.4);
    $compilation = !empty($query['isCompilation']) || isVariousArtistsQuery($cleanArtist);

    if ($compilation) {
        if (isVariousArtistsQuery($candArtist)) {
            $total += 35;
        } elseif (!empty($query['seriesName'])) {
            $total += (int) round(computeTextOverlapScore((string) $query['seriesName'], $candTitle) * 0.4);
        }
    } elseif ($cleanArtist !== '') {
        $artistScore = computeTextOverlapScore($cleanArtist, $candArtist);
        if ($artistScore < 25) {
            if (!$allowCrossArtist || $titleScore < 85) {
                return 0;
            }
            $total -= 40;
        } else {
            $total += $artistScore;
        }
    }

    $candLower = mb_strtolower($candTitle . ' ' . $candArtist, 'UTF-8');
    $queryLower = mb_strtolower($cleanTitle . ' ' . $cleanArtist, 'UTF-8');
    if (
        (strpos($candLower, 'karaoke') !== false || strpos($candLower, 'tribute to') !== false) &&
        strpos($queryLower, 'karaoke') === false &&
        strpos($queryLower, 'tribute') === false
    ) {
        $total -= 80;
    }

    $qYear = (string) ($query['year'] ?? '');
    if ($qYear !== '' && $candYear !== '' && strpos($candYear, substr($qYear, 0, 4)) === 0) {
        $total += 12;
    }

    return $total;
}

function verifyVisualCoverMatch(string $apiKey, array $referenceImage, array $candidates, ?array $ext = null): array {
    if (empty($candidates)) {
        return ['matched' => null, 'reason' => ''];
    }

    $slice = array_slice($candidates, 0, 6);
    $thumbRequests = [];
    foreach ($slice as $i => $cand) {
        $thumbRequests[$i] = [
            'url' => $cand['previewUrl'],
            'headers' => ['Accept: image/*', 'User-Agent: GrooveLog/1.0'],
        ];
    }
    $thumbResults = httpMultiGet($thumbRequests, 6);

    $valid = [];
    foreach ($slice as $i => $cand) {
        $res = $thumbResults[$i] ?? null;
        if (!$res || $res['status'] < 200 || $res['status'] >= 300 || $res['body'] === '') continue;
        $ct = explode(';', $res['contentType'])[0];
        if (strpos($ct, 'image/') !== 0) $ct = 'image/jpeg';
        if (strlen($res['body']) > 1024 * 1024) continue;
        $valid[] = [
            'cand' => $cand,
            'mimeType' => $ct,
            'b64' => base64_encode($res['body']),
        ];
    }

    if (empty($valid)) {
        return ['matched' => null, 'reason' => '候选官方封面图片下载失败，未替换原图。'];
    }

    try {
        $parts = [
            ['text' => '【参考原图：用户拍摄的黑胶唱片封面】'],
            [
                'inlineData' => [
                    'mimeType' => $referenceImage['mimeType'] ?: 'image/jpeg',
                    'data' => $referenceImage['data'],
                ],
            ],
        ];

        foreach ($valid as $idx => $item) {
            $num = $idx + 1;
            $parts[] = ['text' => "【候选图 {$num}】《{$item['cand']['title']}》 - " . ($item['cand']['artist'] ?: '未知')];
            $parts[] = [
                'inlineData' => [
                    'mimeType' => $item['mimeType'],
                    'data' => $item['b64'],
                ],
            ];
        }

        $count = count($valid);
        $parts[] = [
            'text' => implode("\n", [
                "请做最严格的视觉画面比对：判断候选图 1 到 {$count} 中，是否存在与【参考原图】完全同一版封面设计的高清官方扫描图。",
                '判定标准（必须同时满足）：',
                '1. 核心视觉画面完全一致（相同的主体摄影/插画图案、相同构图与文字排版位置）。允许用户拍照产生的角度倾斜、反光、裁剪或实体贴纸差异。',
                '2. 严禁匹配不同版本/再版重绘封面、不同配色的异版封面，更严禁匹配仅专辑名相同的其他专辑！',
                '3. 如果没有任何一张候选图与参考原图属于同一版封面画面，matchedIndex 必须返回 0。',
            ]),
        ];

        if ($ext !== null) {
            $parsed = callExternalAiForJson(
                $ext,
                '你是极其严谨的黑胶唱片封面视觉鉴定专家。宁缺毋滥，只有确认画面完全是同一版封面时才返回对应编号，否则一律返回 0。',
                $parts,
                '{"matchedIndex": 0, "reason": "简短中文比对结论"}'
            );
        } else {
            $aiRes = callGeminiWithRetry($apiKey, FALLBACK_MODEL_ID, [
                'systemInstruction' => [
                    'parts' => [['text' => '你是极其严谨的黑胶唱片封面视觉鉴定专家。宁缺毋滥，只有确认画面完全是同一版封面时才返回对应编号，否则一律返回 0。']]
                ],
                'contents' => [['role' => 'user', 'parts' => $parts]],
                'generationConfig' => [
                    'responseMimeType' => 'application/json',
                    'responseSchema' => [
                        'type' => 'OBJECT',
                        'properties' => [
                            'matchedIndex' => ['type' => 'INTEGER', 'description' => '与用户原图视觉一致的候选图编号（1到N）；若无一致封面则返回 0'],
                            'reason' => ['type' => 'STRING', 'description' => '简短中文比对结论'],
                        ],
                        'required' => ['matchedIndex', 'reason'],
                    ],
                ],
            ]);

            $parsed = parseModelJson($aiRes['text']);
        }
        $idx = (int) ($parsed['matchedIndex'] ?? 0);
        if ($idx >= 1 && $idx <= count($valid)) {
            return [
                'matched' => $valid[$idx - 1]['cand'],
                'reason' => (string) ($parsed['reason'] ?? ''),
            ];
        }
        return [
            'matched' => null,
            'reason' => (string) ($parsed['reason'] ?? '检索到的官方封面与您拍摄的唱片版本画面不一致，已拒绝使用其他版本或同名封面替代。'),
        ];
    } catch (Exception $e) {
        return [
            'matched' => null,
            'reason' => '封面视觉一致性校验未通过（可能触及临时限流），为防止误配不同版本未直接替代。',
        ];
    }
}

define('MUSICBRAINZ_UA', 'GrooveLogVinylCollector/1.2 (contact@exvita.com)');

function fetchMusicBrainzJson(string $url): ?array {
    static $lastMbRequestAt = 0.0;

    $elapsedUs = (int) round((microtime(true) - $lastMbRequestAt) * 1000000);
    if ($lastMbRequestAt > 0 && $elapsedUs < 1100000) {
        usleep(1100000 - $elapsedUs);
    }

    for ($attempt = 0; $attempt < 2; $attempt++) {
        $lastMbRequestAt = microtime(true);
        $res = httpMultiGet([
            'mb' => [
                'url' => $url,
                'headers' => ['User-Agent: ' . MUSICBRAINZ_UA, 'Accept: application/json'],
            ],
        ], 6);
        $item = $res['mb'] ?? null;
        if (!$item) {
            return null;
        }
        if ((int) ($item['status'] ?? 0) === 200) {
            $decoded = json_decode((string) ($item['body'] ?? ''), true);
            return is_array($decoded) ? $decoded : null;
        }
        if ((int) ($item['status'] ?? 0) === 503 && $attempt === 0) {
            usleep(1200000);
            continue;
        }
        return null;
    }
    return null;
}

function normalizeDatabaseTier($raw): string {
    if ($raw === 'top2' || $raw === 'top3') {
        return $raw;
    }
    return 'top1';
}

function getDatabaseTierLabel(string $tier): string {
    if ($tier === 'top2') return 'Top 2 · Deezer 全球专辑库';
    if ($tier === 'top3') return 'Top 3 · MusicBrainz 实体档案库';
    return 'Top 1 · Apple Music / iTunes';
}

function findOfficialAlbumCover(string $apiKey, array $input, ?array $ext = null): array {
    $tier = normalizeDatabaseTier($input['databaseTier'] ?? 'top1');
    $tierLabel = getDatabaseTierLabel($tier);

    $title = trim((string) ($input['title'] ?? ''));
    if ($title === '') {
        return [
            'coverImage' => '',
            'coverUrl' => '',
            'source' => '',
            'visualVerified' => false,
            'matchedDatabase' => $tier,
            'matchedDatabaseLabel' => $tierLabel,
        ];
    }

    $cleanTitle = cleanSearchTerm($title) ?: $title;
    $rawArtist = (string) ($input['artist'] ?? '');
    $cleanArtist = isVariousArtistsQuery($rawArtist) ? '' : cleanSearchTerm($rawArtist);
    $term = trim($cleanTitle . ' ' . $cleanArtist);
    if ($term === '') {
        return [
            'coverImage' => '',
            'coverUrl' => '',
            'source' => '',
            'visualVerified' => false,
            'matchedDatabase' => $tier,
            'matchedDatabaseLabel' => $tierLabel,
        ];
    }

    $hasCJK = preg_match('/[\x{3040}-\x{30ff}\x{4e00}-\x{9fff}]/u', $title . ' ' . $rawArtist) === 1;
    $hasRef = !empty($input['referenceImage']['data']);

    $dedup = [];

    if ($tier === 'top1') {
        $searchReqs = [
            'itunes_us' => 'https://itunes.apple.com/search?' . http_build_query(['term' => $term, 'entity' => 'album', 'limit' => 8, 'country' => 'US']),
            'itunes_gb' => 'https://itunes.apple.com/search?' . http_build_query(['term' => $term, 'entity' => 'album', 'limit' => 8, 'country' => 'GB']),
        ];
        if ($hasCJK) {
            $searchReqs['itunes_jp'] = 'https://itunes.apple.com/search?' . http_build_query(['term' => $term, 'entity' => 'album', 'limit' => 8, 'country' => 'JP']);
        }
        $responses = httpMultiGet($searchReqs, 5);
        foreach (['itunes_us', 'itunes_jp', 'itunes_gb'] as $key) {
            if (!isset($responses[$key]) || $responses[$key]['status'] !== 200) continue;
            $data = json_decode($responses[$key]['body'], true);
            foreach ($data['results'] ?? [] as $item) {
                if (empty($item['artworkUrl100']) || empty($item['collectionName'])) continue;
                $score = scoreAlbumCandidate($input, (string) $item['collectionName'], (string) ($item['artistName'] ?? ''), (string) ($item['releaseDate'] ?? ''), $hasRef);
                if ($score <= 0) continue;
                $hdUrl = preg_replace('/\/\d+x\d+bb\./', '/1000x1000bb.', (string) $item['artworkUrl100']);
                $previewUrl = preg_replace('/\/\d+x\d+bb\./', '/250x250bb.', (string) $item['artworkUrl100']);
                if (!isset($dedup[$hdUrl]) || $score > $dedup[$hdUrl]['score']) {
                    $dedup[$hdUrl] = [
                        'previewUrl' => $previewUrl,
                        'hdUrl' => $hdUrl,
                        'score' => $score,
                        'source' => 'Apple Music / iTunes',
                        'title' => (string) $item['collectionName'],
                        'artist' => (string) ($item['artistName'] ?? ''),
                    ];
                }
            }
        }
    } elseif ($tier === 'top2') {
        $responses = httpMultiGet([
            'deezer' => 'https://api.deezer.com/search/album?' . http_build_query(['q' => $term, 'limit' => 8]),
        ], 5);
        if (isset($responses['deezer']) && $responses['deezer']['status'] === 200) {
            $data = json_decode($responses['deezer']['body'], true);
            foreach ($data['data'] ?? [] as $item) {
                $hdUrl = $item['cover_xl'] ?? ($item['cover_big'] ?? '');
                $previewUrl = $item['cover_medium'] ?? ($item['cover_big'] ?? $hdUrl);
                if ($hdUrl === '' || $previewUrl === '' || empty($item['title'])) continue;
                $candArtist = (string) ($item['artist']['name'] ?? '');
                $score = scoreAlbumCandidate($input, (string) $item['title'], $candArtist, '', $hasRef);
                if ($score <= 0) continue;
                if (!isset($dedup[$hdUrl]) || $score > $dedup[$hdUrl]['score']) {
                    $dedup[$hdUrl] = [
                        'previewUrl' => $previewUrl,
                        'hdUrl' => $hdUrl,
                        'score' => $score,
                        'source' => 'Deezer',
                        'title' => (string) $item['title'],
                        'artist' => $candArtist,
                    ];
                }
            }
        }
    } else {
        $cleanTitleQ = str_replace('"', '', $cleanTitle);
        $cleanArtistQ = str_replace('"', '', $cleanArtist);
        $lucene = $cleanArtistQ !== ''
            ? "release:\"{$cleanTitleQ}\" AND artist:\"{$cleanArtistQ}\""
            : "release:\"{$cleanTitleQ}\"";

        $mbData = fetchMusicBrainzJson('https://musicbrainz.org/ws/2/release/?' . http_build_query(['query' => $lucene, 'fmt' => 'json', 'limit' => 8]));
        $releases = $mbData['releases'] ?? [];
        if (empty($releases)) {
            $mbFallback = fetchMusicBrainzJson('https://musicbrainz.org/ws/2/release/?' . http_build_query(['query' => $term, 'fmt' => 'json', 'limit' => 8]));
            $releases = $mbFallback['releases'] ?? [];
        }

        $headReqs = [];
        $mbMeta = [];
        foreach ($releases as $rel) {
            if (empty($rel['id']) || empty($rel['title'])) continue;
            $names = [];
            foreach ($rel['artist-credit'] ?? [] as $ac) {
                if (!empty($ac['name'])) $names[] = $ac['name'];
            }
            $artistName = implode(' ', $names);
            $score = scoreAlbumCandidate($input, (string) $rel['title'], $artistName, (string) ($rel['date'] ?? ''), $hasRef);
            if ($score >= 45 && count($headReqs) < 5) {
                $rid = (string) $rel['id'];
                $previewUrl = "https://coverartarchive.org/release/{$rid}/front-250";
                $headReqs[$rid] = [
                    'url' => $previewUrl,
                    'method' => 'HEAD',
                    'headers' => ['User-Agent: ' . MUSICBRAINZ_UA],
                ];
                $mbMeta[$rid] = [
                    'title' => (string) $rel['title'],
                    'artist' => $artistName,
                    'score' => $score,
                    'rgId' => (string) ($rel['release-group']['id'] ?? ''),
                ];
            }
        }
        if (!empty($headReqs)) {
            $heads = httpMultiGet($headReqs, 5);
            foreach ($heads as $rid => $h) {
                if ($h['status'] >= 200 && $h['status'] < 300) {
                    $hdUrl = "https://coverartarchive.org/release/{$rid}/front-1200";
                    if (!isset($dedup[$hdUrl])) {
                        $dedup[$hdUrl] = [
                            'previewUrl' => $h['effectiveUrl'] ?: "https://coverartarchive.org/release/{$rid}/front-250",
                            'hdUrl' => $hdUrl,
                            'score' => $mbMeta[$rid]['score'],
                            'source' => 'MusicBrainz / Cover Art Archive',
                            'title' => $mbMeta[$rid]['title'],
                            'artist' => $mbMeta[$rid]['artist'],
                        ];
                    }
                } elseif (!empty($mbMeta[$rid]['rgId'])) {
                    $rgId = $mbMeta[$rid]['rgId'];
                    $rgCheck = httpMultiGet([
                        'rg' => [
                            'url' => "https://coverartarchive.org/release-group/{$rgId}/front-250",
                            'method' => 'HEAD',
                            'headers' => ['User-Agent: ' . MUSICBRAINZ_UA],
                        ]
                    ], 4);
                    $rgH = $rgCheck['rg'] ?? null;
                    if ($rgH && $rgH['status'] >= 200 && $rgH['status'] < 300) {
                        $hdUrl = "https://coverartarchive.org/release-group/{$rgId}/front-500";
                        if (!isset($dedup[$hdUrl])) {
                            $dedup[$hdUrl] = [
                                'previewUrl' => $rgH['effectiveUrl'] ?: "https://coverartarchive.org/release-group/{$rgId}/front-250",
                                'hdUrl' => $hdUrl,
                                'score' => $mbMeta[$rid]['score'],
                                'source' => 'MusicBrainz / Cover Art Archive',
                                'title' => $mbMeta[$rid]['title'],
                                'artist' => $mbMeta[$rid]['artist'],
                            ];
                        }
                    }
                }
            }
        }
    }

    $pool = array_values($dedup);
    usort($pool, function ($a, $b) {
        return $b['score'] <=> $a['score'];
    });

    $nextTierHint = $tier === 'top1'
        ? '可点击下方尝试 Top 2（Deezer）或 Top 3（MusicBrainz 实体库）再次匹配。'
        : ($tier === 'top2'
            ? '可点击下方尝试 Top 3（MusicBrainz 实体库）再次匹配。'
            : '已遍历 Top 3 实体档案库，可微调专辑名/艺术家后重试或使用拍摄原图保存。');

    if (empty($pool)) {
        return [
            'coverImage' => '',
            'coverUrl' => '',
            'source' => '',
            'visualVerified' => false,
            'rejectedReason' => "{$tierLabel} 未检索到匹配的官方专辑封面。{$nextTierHint}",
            'matchedDatabase' => $tier,
            'matchedDatabaseLabel' => $tierLabel,
        ];
    }

    $chosen = null;
    $rejectedReason = '';
    $visualVerified = false;

    if ($hasRef) {
        $check = verifyVisualCoverMatch($apiKey, $input['referenceImage'], $pool, $ext);
        $chosen = $check['matched'];
        $rejectedReason = $check['reason'];
        $visualVerified = ($chosen !== null);
    } else {
        $chosen = $pool[0];
    }

    if ($chosen === null) {
        $reasonPrefix = $rejectedReason !== '' ? $rejectedReason : "{$tierLabel} 检索到的封面与拍摄画面不一致，已拒绝误配替代。";
        return [
            'coverImage' => '',
            'coverUrl' => '',
            'source' => '',
            'visualVerified' => false,
            'rejectedReason' => "{$reasonPrefix} {$nextTierHint}",
            'matchedDatabase' => $tier,
            'matchedDatabaseLabel' => $tierLabel,
        ];
    }

    $imgDownloads = httpMultiGet([
        'hd' => ['url' => $chosen['hdUrl'], 'headers' => ['Accept: image/*', 'User-Agent: ' . MUSICBRAINZ_UA]],
    ], 7);
    $hdDataUrl = '';
    $hdRes = $imgDownloads['hd'] ?? null;
    if ($hdRes && $hdRes['status'] >= 200 && $hdRes['status'] < 300 && $hdRes['body'] !== '' && strlen($hdRes['body']) <= 2 * 1024 * 1024) {
        $ct = explode(';', $hdRes['contentType'])[0];
        if (strpos($ct, 'image/') === 0) {
            $hdDataUrl = 'data:' . $ct . ';base64,' . base64_encode($hdRes['body']);
        }
    }
    if ($hdDataUrl === '') {
        $prevDownloads = httpMultiGet([
            'prev' => ['url' => $chosen['previewUrl'], 'headers' => ['Accept: image/*', 'User-Agent: ' . MUSICBRAINZ_UA]],
        ], 6);
        $prevRes = $prevDownloads['prev'] ?? null;
        if ($prevRes && $prevRes['status'] >= 200 && $prevRes['status'] < 300 && $prevRes['body'] !== '' && strlen($prevRes['body']) <= 2 * 1024 * 1024) {
            $ct = explode(';', $prevRes['contentType'])[0];
            if (strpos($ct, 'image/') === 0) {
                $hdDataUrl = 'data:' . $ct . ';base64,' . base64_encode($prevRes['body']);
            }
        }
    }

    return [
        'coverImage' => $hdDataUrl !== '' ? $hdDataUrl : $chosen['hdUrl'],
        'coverUrl' => $chosen['hdUrl'],
        'source' => $chosen['source'],
        'visualVerified' => $visualVerified,
        'matchedDatabase' => $tier,
        'matchedDatabaseLabel' => $tierLabel,
    ];
}

/* ==================== Music Links & Tracklist Enrichment ==================== */

function formatDurationSeconds(int $totalSeconds): string {
    if ($totalSeconds <= 0) return '';
    $mins = (int) floor($totalSeconds / 60);
    $secs = $totalSeconds % 60;
    return $mins . ':' . str_pad((string) $secs, 2, '0', STR_PAD_LEFT);
}

function enrichAlbumMetadata(array $input): array {
    $tier = normalizeDatabaseTier($input['databaseTier'] ?? 'top1');
    $tierLabel = getDatabaseTierLabel($tier);

    $title = trim((string) ($input['title'] ?? ''));
    if ($title === '') {
        return [
            'musicLinks' => new stdClass(),
            'tracklist' => [],
            'matchedDatabase' => $tier,
            'matchedDatabaseLabel' => $tierLabel,
        ];
    }

    $cleanTitle = cleanSearchTerm($title) ?: $title;
    $rawArtist = (string) ($input['artist'] ?? '');
    $cleanArtist = isVariousArtistsQuery($rawArtist) ? '' : cleanSearchTerm($rawArtist);
    $term = trim($cleanTitle . ' ' . $cleanArtist);
    if ($term === '') {
        return [
            'musicLinks' => new stdClass(),
            'tracklist' => [],
            'matchedDatabase' => $tier,
            'matchedDatabaseLabel' => $tierLabel,
        ];
    }

    $hasCJK = preg_match('/[\x{3040}-\x{30ff}\x{4e00}-\x{9fff}]/u', $title . ' ' . $rawArtist) === 1;
    $encodedTerm = rawurlencode($term);
    $appleUrl = 'https://music.apple.com/search?term=' . $encodedTerm;
    $neteaseUrl = 'https://music.163.com/#/search/m/?s=' . $encodedTerm . '&type=10';
    $qqFinalUrl = 'https://y.qq.com/n/ryqq/search?w=' . $encodedTerm . '&t=album';
    $tracklist = [];
    $trackSource = '';
    $resolvedYear = null;
    $resolvedLabel = null;

    if ($tier === 'top1') {
        $mh = curl_multi_init();
        $handles = [];

        $itCountries = $hasCJK ? ['CN', 'JP', 'US'] : ['US', 'GB'];
        foreach ($itCountries as $country) {
            $url = 'https://itunes.apple.com/search?' . http_build_query([
                'term' => $term,
                'entity' => 'album',
                'limit' => 6,
                'country' => $country,
            ]);
            $ch = curl_init($url);
            curl_setopt_array($ch, [
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_TIMEOUT => 5,
                CURLOPT_CONNECTTIMEOUT => 4,
                CURLOPT_HTTPHEADER => ['User-Agent: GrooveLog/1.0'],
            ]);
            curl_multi_add_handle($mh, $ch);
            $handles['it_' . $country] = $ch;
        }

        $neCh = curl_init('https://music.163.com/api/cloudsearch/pc');
        curl_setopt_array($neCh, [
            CURLOPT_POST => true,
            CURLOPT_POSTFIELDS => http_build_query(['s' => $term, 'type' => '10', 'limit' => '6']),
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 5,
            CURLOPT_CONNECTTIMEOUT => 4,
            CURLOPT_HTTPHEADER => [
                'Content-Type: application/x-www-form-urlencoded',
                'Referer: https://music.163.com/',
                'User-Agent: Mozilla/5.0',
            ],
        ]);
        curl_multi_add_handle($mh, $neCh);
        $handles['netease'] = $neCh;

        $qqUrl = 'https://c.y.qq.com/soso/fcgi-bin/client_search_cp?' . http_build_query([
            'p' => 1,
            'n' => 6,
            'w' => $term,
            't' => 8,
            'format' => 'json',
        ]);
        $qqCh = curl_init($qqUrl);
        curl_setopt_array($qqCh, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 5,
            CURLOPT_CONNECTTIMEOUT => 4,
            CURLOPT_HTTPHEADER => [
                'Referer: https://y.qq.com/',
                'User-Agent: Mozilla/5.0',
            ],
        ]);
        curl_multi_add_handle($mh, $qqCh);
        $handles['qq'] = $qqCh;

        $active = null;
        do {
            $mrc = curl_multi_exec($mh, $active);
            if ($active) curl_multi_select($mh, 0.2);
        } while ($active && $mrc === CURLM_OK);

        $resMap = [];
        foreach ($handles as $k => $ch) {
            $resMap[$k] = [
                'status' => (int) curl_getinfo($ch, CURLINFO_HTTP_CODE),
                'body' => (string) curl_multi_getcontent($ch),
            ];
            curl_multi_remove_handle($mh, $ch);
            curl_close($ch);
        }
        curl_multi_close($mh);

        $bestItunes = null;
        foreach ($itCountries as $country) {
            $r = $resMap['it_' . $country] ?? null;
            if (!$r || $r['status'] !== 200) continue;
            $data = json_decode($r['body'], true);
            foreach ($data['results'] ?? [] as $item) {
                if (empty($item['collectionId']) || empty($item['collectionName'])) continue;
                $score = scoreAlbumCandidate($input, (string) $item['collectionName'], (string) ($item['artistName'] ?? ''), (string) ($item['releaseDate'] ?? ''), false);
                if ($score >= 70 && ($bestItunes === null || $score > $bestItunes['score'])) {
                    $bestItunes = [
                        'id' => (int) $item['collectionId'],
                        'url' => (string) ($item['collectionViewUrl'] ?? ''),
                        'score' => $score,
                    ];
                }
            }
        }
        if ($bestItunes !== null && $bestItunes['url'] !== '') {
            $appleUrl = $bestItunes['url'];
        }

        if (($resMap['netease']['status'] ?? 0) === 200) {
            $neData = json_decode($resMap['netease']['body'], true);
            $bestNe = null;
            foreach ($neData['result']['albums'] ?? [] as $album) {
                if (empty($album['id']) || empty($album['name'])) continue;
                $year = !empty($album['publishTime']) ? gmdate('Y', (int) ($album['publishTime'] / 1000)) : '';
                $score = scoreAlbumCandidate($input, (string) $album['name'], (string) ($album['artist']['name'] ?? ''), $year, false);
                if ($score >= 70 && ($bestNe === null || $score > $bestNe['score'])) {
                    $bestNe = ['id' => (string) $album['id'], 'score' => $score];
                }
            }
            if ($bestNe !== null) {
                $neteaseUrl = 'https://music.163.com/album?id=' . $bestNe['id'];
            }
        }

        $qqMid = '';
        if (($resMap['qq']['status'] ?? 0) === 200) {
            $qqData = json_decode($resMap['qq']['body'], true);
            $bestQq = null;
            foreach ($qqData['data']['album']['list'] ?? [] as $album) {
                if (empty($album['albumMID']) || empty($album['albumName'])) continue;
                $score = scoreAlbumCandidate($input, (string) $album['albumName'], (string) ($album['singerName'] ?? ''), (string) ($album['publicTime'] ?? ''), false);
                if ($score >= 70 && ($bestQq === null || $score > $bestQq['score'])) {
                    $bestQq = ['mid' => (string) $album['albumMID'], 'score' => $score];
                }
            }
            if ($bestQq !== null) {
                $qqMid = $bestQq['mid'];
                $qqFinalUrl = 'https://y.qq.com/n/ryqq/albumDetail/' . $qqMid;
            }
        }

        $detailReqs = [];
        if ($bestItunes !== null) {
            $detailReqs['itunes_tracks'] = 'https://itunes.apple.com/lookup?' . http_build_query([
                'id' => $bestItunes['id'],
                'entity' => 'song',
                'limit' => 200,
            ]);
        }
        if ($qqMid !== '') {
            $detailReqs['qq_tracks'] = [
                'url' => 'https://c.y.qq.com/v8/fcg-bin/fcg_v8_album_info_cp.fcg?albummid=' . rawurlencode($qqMid) . '&format=json',
                'headers' => ['Referer: https://y.qq.com/', 'User-Agent: Mozilla/5.0'],
            ];
        }
        if (!empty($detailReqs)) {
            $detailRes = httpMultiGet($detailReqs, 5);
            if (!empty($detailRes['itunes_tracks']) && $detailRes['itunes_tracks']['status'] === 200) {
                $itTracks = json_decode($detailRes['itunes_tracks']['body'], true);
                foreach ($itTracks['results'] ?? [] as $row) {
                    if (($row['wrapperType'] ?? '') === 'track' && !empty($row['trackName'])) {
                        $tracklist[] = [
                            'disc' => (int) ($row['discNumber'] ?? 1),
                            'number' => isset($row['trackNumber']) ? (int) $row['trackNumber'] : (count($tracklist) + 1),
                            'title' => (string) $row['trackName'],
                            'duration' => formatDurationSeconds(isset($row['trackTimeMillis']) ? (int) round($row['trackTimeMillis'] / 1000) : 0),
                        ];
                    }
                }
                if (!empty($tracklist)) {
                    $trackSource = 'Apple Music / iTunes';
                }
            }
            if (empty($tracklist) && !empty($detailRes['qq_tracks']) && $detailRes['qq_tracks']['status'] === 200) {
                $qqTracks = json_decode($detailRes['qq_tracks']['body'], true);
                $idx = 1;
                foreach ($qqTracks['data']['list'] ?? [] as $row) {
                    if (!empty($row['songname'])) {
                        $tracklist[] = [
                            'disc' => (int) ($row['belongCD'] ?? 1),
                            'number' => $idx++,
                            'title' => (string) $row['songname'],
                            'duration' => formatDurationSeconds((int) ($row['interval'] ?? 0)),
                        ];
                    }
                }
                if (!empty($tracklist)) {
                    $trackSource = 'QQ 音乐';
                }
            }
        }
    } elseif ($tier === 'top2') {
        $dzSearch = httpMultiGet([
            'dz' => 'https://api.deezer.com/search/album?' . http_build_query(['q' => $term, 'limit' => 5]),
        ], 5);
        if (!empty($dzSearch['dz']) && $dzSearch['dz']['status'] === 200) {
            $dzData = json_decode($dzSearch['dz']['body'], true);
            $bestDz = null;
            foreach ($dzData['data'] ?? [] as $item) {
                if (empty($item['id']) || empty($item['title'])) continue;
                $score = scoreAlbumCandidate($input, (string) $item['title'], (string) ($item['artist']['name'] ?? ''), '', false);
                if ($score >= 70 && ($bestDz === null || $score > $bestDz['score'])) {
                    $bestDz = ['id' => (string) $item['id'], 'score' => $score];
                }
            }
            if ($bestDz !== null) {
                $dzAlbum = httpMultiGet([
                    'album' => 'https://api.deezer.com/album/' . $bestDz['id'],
                ], 5);
                if (!empty($dzAlbum['album']) && $dzAlbum['album']['status'] === 200) {
                    $albumJson = json_decode($dzAlbum['album']['body'], true);
                    $idx = 1;
                    foreach ($albumJson['tracks']['data'] ?? [] as $t) {
                        if (!empty($t['title'])) {
                            $tracklist[] = [
                                'disc' => (int) ($t['disk_number'] ?? 1),
                                'number' => (int) ($t['track_position'] ?? $idx),
                                'title' => (string) $t['title'],
                                'duration' => formatDurationSeconds((int) ($t['duration'] ?? 0)),
                            ];
                            $idx++;
                        }
                    }
                    if (!empty($tracklist)) {
                        $trackSource = 'Deezer';
                    }
                }
            }
        }
    } else {
        $cleanTitleQ = str_replace('"', '', $cleanTitle);
        $cleanArtistQ = str_replace('"', '', $cleanArtist);
        $lucene = $cleanArtistQ !== ''
            ? "release:\"{$cleanTitleQ}\" AND artist:\"{$cleanArtistQ}\""
            : "release:\"{$cleanTitleQ}\"";

        $mbData = fetchMusicBrainzJson('https://musicbrainz.org/ws/2/release/?' . http_build_query(['query' => $lucene, 'fmt' => 'json', 'limit' => 6]));
        $releases = $mbData['releases'] ?? [];
        if (empty($releases)) {
            $mbFallback = fetchMusicBrainzJson('https://musicbrainz.org/ws/2/release/?' . http_build_query(['query' => $term, 'fmt' => 'json', 'limit' => 6]));
            $releases = $mbFallback['releases'] ?? [];
        }

        if (!empty($releases)) {
            $bestMb = null;
            foreach ($releases as $rel) {
                if (empty($rel['id']) || empty($rel['title'])) continue;
                $names = [];
                foreach ($rel['artist-credit'] ?? [] as $ac) {
                    if (!empty($ac['name'])) $names[] = $ac['name'];
                }
                $artistName = implode(' ', $names);
                $score = scoreAlbumCandidate($input, (string) $rel['title'], $artistName, (string) ($rel['date'] ?? ''), false);
                if ($score >= 55 && ($bestMb === null || $score > $bestMb['score'])) {
                    $bestMb = ['id' => (string) $rel['id'], 'score' => $score];
                }
            }
            if ($bestMb !== null) {
                $detailUrl = 'https://musicbrainz.org/ws/2/release/' . rawurlencode($bestMb['id']) . '?inc=recordings+labels&fmt=json';
                $detail = fetchMusicBrainzJson($detailUrl);
                if (is_array($detail)) {
                    foreach ($detail['media'] ?? [] as $medium) {
                        $discNum = (int) ($medium['position'] ?? 1);
                        foreach ($medium['tracks'] ?? [] as $tr) {
                            if (empty($tr['title'])) continue;
                            $lenMs = isset($tr['length']) ? (int) $tr['length'] : 0;
                            $tracklist[] = [
                                'disc' => $discNum,
                                'number' => isset($tr['position']) ? (int) $tr['position'] : (count($tracklist) + 1),
                                'title' => (string) $tr['title'],
                                'duration' => formatDurationSeconds($lenMs > 0 ? (int) round($lenMs / 1000) : 0),
                            ];
                        }
                    }
                    if (!empty($detail['date'])) {
                        $resolvedYear = substr((string) $detail['date'], 0, 4);
                    }
                    if (!empty($detail['label-info'][0]['label']['name'])) {
                        $resolvedLabel = (string) $detail['label-info'][0]['label']['name'];
                    }
                    if (!empty($tracklist)) {
                        $trackSource = 'MusicBrainz';
                    }
                }
            }
        }
    }

    $result = [
        'musicLinks' => [
            'appleMusic' => $appleUrl,
            'netease' => $neteaseUrl,
            'qqMusic' => $qqFinalUrl,
        ],
        'tracklist' => $tracklist,
        'matchedDatabase' => $tier,
        'matchedDatabaseLabel' => $tierLabel,
    ];
    if ($trackSource !== '') {
        $result['trackSource'] = $trackSource;
    }
    if ($resolvedYear !== null && $resolvedYear !== '') {
        $result['resolvedYear'] = $resolvedYear;
    }
    if ($resolvedLabel !== null && $resolvedLabel !== '') {
        $result['resolvedLabel'] = $resolvedLabel;
    }
    return $result;
}

/* ==================== Route Dispatch ==================== */

$uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$route = $_GET['route'] ?? $uriPath;

// Normalize trailing slash and strip prefix up to /api
$apiPos = strpos($route, '/api');
if ($apiPos !== false) {
    $route = substr($route, $apiPos);
}
$route = rtrim($route, '/');

function getPosterTempDir(): string {
    $dir = rtrim(sys_get_temp_dir(), '/\\') . DIRECTORY_SEPARATOR . 'groovelog_posters';
    if (!is_dir($dir)) {
        @mkdir($dir, 0700, true);
    }
    return $dir;
}

function cleanupExpiredPosterFiles(string $dir, int $ttlSeconds = 120): void {
    if (!is_dir($dir)) return;
    $now = time();
    $files = @glob($dir . DIRECTORY_SEPARATOR . '*.json');
    if (!is_array($files)) return;
    foreach ($files as $metaFile) {
        $mtime = @filemtime($metaFile);
        if ($mtime !== false && ($now - $mtime) > $ttlSeconds) {
            $pngFile = preg_replace('/\.json$/', '.png', $metaFile);
            if ($pngFile && file_exists($pngFile)) @unlink($pngFile);
            @unlink($metaFile);
        }
    }
}

function sanitizePosterFilename($raw): string {
    $name = trim((string) $raw);
    if ($name === '') $name = 'groovelog-poster.png';
    $name = preg_replace('/[\/\\\\?%*:|"<>]+/', '-', $name);
    $name = preg_replace('/\s+/', '-', (string) $name);
    $name = preg_replace('/-+/', '-', (string) $name);
    $name = trim((string) $name, '-');
    if ($name === '') $name = 'groovelog-poster';
    if (function_exists('mb_substr')) {
        $name = mb_substr($name, 0, 96, 'UTF-8');
    } else {
        $name = substr($name, 0, 96);
    }
    if (strtolower(substr($name, -4)) !== '.png') {
        $name .= '.png';
    }
    return $name;
}

try {
    if ($route === '/api/health') {
        sendJson(['ok' => true, 'runtime' => 'php']);
    }

    if ($route === '/api/poster/file' && $_SERVER['REQUEST_METHOD'] === 'GET') {
        $dir = getPosterTempDir();
        cleanupExpiredPosterFiles($dir);
        $token = trim((string) ($_GET['token'] ?? ''));
        if (!preg_match('/^[a-f0-9]{16,64}$/', $token)) {
            sendJson(['error' => '无效的海报下载凭证。'], 400);
        }
        $metaPath = $dir . DIRECTORY_SEPARATOR . $token . '.json';
        $pngPath = $dir . DIRECTORY_SEPARATOR . $token . '.png';
        if (!file_exists($metaPath) || !file_exists($pngPath)) {
            sendJson(['error' => '海报下载链接已过期，请重新点击下载。'], 404);
        }
        $meta = json_decode((string) @file_get_contents($metaPath), true);
        $filename = sanitizePosterFilename($meta['filename'] ?? 'groovelog-poster.png');
        $disposition = (($_GET['disposition'] ?? '') === 'inline') ? 'inline' : 'attachment';
        $asciiFallback = preg_replace('/[^\x20-\x7e]/', '_', $filename);
        $encodedName = rawurlencode($filename);

        header_remove('Content-Type');
        header('Content-Type: image/png');
        header('Content-Length: ' . filesize($pngPath));
        header('Content-Disposition: ' . $disposition . '; filename="' . $asciiFallback . '"; filename*=UTF-8\'\'' . $encodedName);
        header('Cache-Control: no-store, max-age=0');
        header('X-Content-Type-Options: nosniff');
        readfile($pngPath);
        exit;
    }

    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        sendJson(['error' => 'Method not allowed'], 405);
    }

    $body = getJsonBody();

    if ($route === '/api/poster/prepare') {
        $rawData = trim((string) ($body['imageBase64'] ?? ''));
        if ($rawData === '') {
            sendJson(['error' => '缺少 PNG 图片数据。'], 400);
        }
        $b64 = strpos($rawData, ',') !== false ? explode(',', $rawData, 2)[1] : $rawData;
        $bin = base64_decode($b64, true);
        if (
            $bin === false ||
            strlen($bin) < 16 ||
            strlen($bin) > 12 * 1024 * 1024 ||
            substr($bin, 0, 4) !== "\x89PNG"
        ) {
            sendJson(['error' => '仅支持有效 PNG 图片数据。'], 400);
        }

        $dir = getPosterTempDir();
        cleanupExpiredPosterFiles($dir);
        $token = bin2hex(random_bytes(16));
        $filename = sanitizePosterFilename($body['filename'] ?? 'groovelog-poster.png');

        $okPng = @file_put_contents($dir . DIRECTORY_SEPARATOR . $token . '.png', $bin);
        $okMeta = @file_put_contents($dir . DIRECTORY_SEPARATOR . $token . '.json', json_encode(['filename' => $filename]));
        if ($okPng === false || $okMeta === false) {
            sendJson(['error' => '服务器临时目录不可写，请使用全屏长按存图。'], 500);
        }

        $scriptDir = str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/api/index.php'));
        $apiBasePrefix = preg_replace('#/api$#', '', rtrim($scriptDir, '/'));
        if ($apiBasePrefix === '/') $apiBasePrefix = '';

        sendJson([
            'token' => $token,
            'filename' => $filename,
            'downloadUrl' => $apiBasePrefix . '/api/poster/file?token=' . $token . '&disposition=attachment',
            'viewUrl' => $apiBasePrefix . '/api/poster/file?token=' . $token . '&disposition=inline',
        ]);
    }

    $headerKey = getHeaderApiKey();
    $geminiModel = getHeaderGeminiModel();
    $ext = getExternalAiConfig();
    $apiKey = $ext !== null ? '' : getApiKey();

    // 0. Test API Key & Connectivity
    if ($route === '/api/config/test') {
        if ($ext !== null) {
            callExternalAiForJson(
                $ext,
                '你是连通性测试助手，只输出合法 JSON。',
                [['text' => '请返回 {"status":"ok"}']],
                '{"status":"ok"}'
            );
            sendJson([
                'ok' => true,
                'source' => 'custom_external',
                'message' => '连接成功：外部接口（' . $ext['model'] . '）验证通过，可正常使用。',
            ]);
        }

        $probe = httpMultiGet([
            'probe' => [
                'url' => 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1',
                'headers' => [
                    'x-goog-api-key: ' . $apiKey,
                    'User-Agent: aistudio-build',
                ],
            ],
        ], 8);
        $res = $probe['probe'] ?? ['status' => 0, 'body' => ''];
        $status = (int) ($res['status'] ?? 0);
        if ($status < 200 || $status >= 300) {
            $errJson = json_decode((string) ($res['body'] ?? ''), true);
            $errMsg = $errJson['error']['message'] ?? ('API Key 验证失败（HTTP ' . $status . '），请检查密钥是否正确。');
            sendJson(['ok' => false, 'error' => $errMsg], $status >= 400 ? $status : 500);
        }
        sendJson([
            'ok' => true,
            'source' => $headerKey !== '' ? 'custom' : 'server',
            'message' => $headerKey !== ''
                ? '连接成功：你的个人 Gemini API Key 验证通过，可正常使用。'
                : '连接成功：当前站点默认 API 接口正常可用。',
        ]);
    }

    // 1. Identify Vinyl Cover
    if ($route === '/api/vinyl/identify') {
        $imageBase64 = $body['imageBase64'] ?? '';
        $mimeType = $body['mimeType'] ?? 'image/jpeg';
        $hint = $body['hint'] ?? '';

        if (!is_string($imageBase64) || $imageBase64 === '') {
            sendJson(['error' => '请提供有效的专辑封面图片数据。'], 400);
        }
        if (strpos($imageBase64, ',') !== false) {
            $parts = explode(',', $imageBase64, 2);
            $imageBase64 = $parts[1];
        }

        $promptLines = [
            '你是一位资深黑胶唱片档案管理员与音乐史学者。',
            '请仔细观察这张黑胶唱片封面（或封底/唱片标签/条形码）照片，识别出该专辑的准确信息。',
            '如果图片上有外文专辑名或艺人名，title 和 artist 请保留最通用准确的原名（如果是中文唱片则用中文，英文或日文唱片可用原名并在必要时补充常用中文译名括号）。',
            '【特别注意合辑/系列唱片】：如果这是一张多位艺人合辑（Various Artists）、原声带系列或知名企划合辑（如 Pacific Breeze、Late Night Tales、Blue Note Trip、Café del Mar、Studio One、Now That\'s What I Call Music 等），请将 isCompilation 设为 true，artist 设为 "Various Artists"（或实际署名），并在 seriesName 中提取该合辑所属的系列总名称（去掉 Vol.1 / Part 2 等单卷编号）。如果不是系列合辑，isCompilation 设为 false，seriesName 留空字符串。',
            'genre 请使用简洁清晰的流派分类（例如：Jazz、Rock、City Pop、Classical、Electronic、Soul / R&B、Folk、Hip-Hop、Soundtrack 等）。',
            '如果封面较模糊无法100%确定，请给出最合理的判断并在 confidence 中标注 medium 或 low，在 summary 中说明依据。',
        ];
        if (is_string($hint) && trim($hint) !== '') {
            $promptLines[] = '用户补充提示参考：' . trim($hint);
        }

        $partsIdentify = [
            ['inlineData' => ['mimeType' => $mimeType, 'data' => $imageBase64]],
            ['text' => implode("\n", $promptLines)],
        ];

        if ($ext !== null) {
            $parsed = callExternalAiForJson(
                $ext,
                '你是专业黑胶唱片档案管理员。严格输出合法纯 JSON，禁止在任何字段中输出思考过程或 markdown 代码块。',
                $partsIdentify,
                '{"title":"专辑名","artist":"艺人或Various Artists","year":"1979","genre":"Jazz","label":"厂牌","format":"12\" LP · 33⅓ RPM","isCompilation":false,"seriesName":"","moodTags":["温暖","夜间"],"keyTracks":["Track 1"],"summary":"简短识别说明","confidence":"high"}'
            );
        } else {
            $aiRes = callGeminiWithRetry($apiKey, $geminiModel, [
                'systemInstruction' => [
                    'parts' => [['text' => '你是专业黑胶唱片档案管理员。严格按照 responseSchema 输出合法 JSON，禁止在任何字段中输出思考过程、WAIT、markdown 代码块或省略号占位符。']]
                ],
                'contents' => [[
                    'role' => 'user',
                    'parts' => $partsIdentify,
                ]],
                'generationConfig' => [
                    'thinkingConfig' => ['thinkingLevel' => 'LOW'],
                    'responseMimeType' => 'application/json',
                    'responseSchema' => [
                        'type' => 'OBJECT',
                        'properties' => [
                            'title' => ['type' => 'STRING', 'description' => '专辑名称'],
                            'artist' => ['type' => 'STRING', 'description' => '艺术家或乐队名称，合辑填 Various Artists'],
                            'year' => ['type' => 'STRING', 'description' => '首版或该版发行年份，如 1959'],
                            'genre' => ['type' => 'STRING', 'description' => '音乐流派，如 Jazz, City Pop, Rock'],
                            'label' => ['type' => 'STRING', 'description' => '唱片厂牌，如 Blue Note, Columbia'],
                            'format' => ['type' => 'STRING', 'description' => '建议黑胶规格，如 12" LP · 33⅓ RPM 或 7" · 45 RPM'],
                            'isCompilation' => ['type' => 'BOOLEAN', 'description' => '是否为 Various Artists 多人合辑或系列企划唱片'],
                            'seriesName' => ['type' => 'STRING', 'description' => '所属系列总名称（不含 Vol. 卷号）；非系列合辑留空'],
                            'moodTags' => ['type' => 'ARRAY', 'items' => ['type' => 'STRING'], 'description' => '3到5个简短中文风格或听感关键词'],
                            'keyTracks' => ['type' => 'ARRAY', 'items' => ['type' => 'STRING'], 'description' => '该专辑最有代表性的2到4首曲目名'],
                            'summary' => ['type' => 'STRING', 'description' => '1到2句中文专辑简评与识别依据说明'],
                            'confidence' => ['type' => 'STRING', 'description' => '识别置信度：high、medium 或 low'],
                        ],
                        'required' => ['title', 'artist', 'year', 'genre', 'label', 'format', 'isCompilation', 'seriesName', 'moodTags', 'keyTracks', 'summary', 'confidence'],
                    ],
                ],
            ]);

            $parsed = parseModelJson($aiRes['text']);
        }
        if (hasCorruptedText($parsed['title'] ?? '') || hasCorruptedText($parsed['artist'] ?? '')) {
            sendJson(['error' => '封面识别返回格式异常，请点击重试识别。'], 502);
        }

        $tier = normalizeDatabaseTier($body['databaseTier'] ?? 'top1');
        $enrichInput = [
            'title' => (string) ($parsed['title'] ?? ''),
            'artist' => (string) ($parsed['artist'] ?? ''),
            'year' => (string) ($parsed['year'] ?? ''),
            'isCompilation' => !empty($parsed['isCompilation']),
            'seriesName' => (string) ($parsed['seriesName'] ?? ''),
            'databaseTier' => $tier,
        ];

        $officialCover = findOfficialAlbumCover($apiKey, array_merge($enrichInput, [
            'referenceImage' => ['data' => $imageBase64, 'mimeType' => $mimeType],
        ]), $ext);
        $enriched = enrichAlbumMetadata($enrichInput);

        if (empty($parsed['year']) && !empty($enriched['resolvedYear'])) {
            $parsed['year'] = $enriched['resolvedYear'];
        }
        if (empty($parsed['label']) && !empty($enriched['resolvedLabel'])) {
            $parsed['label'] = $enriched['resolvedLabel'];
        }
        $parsed['musicLinks'] = $enriched['musicLinks'];
        $parsed['tracklist'] = $enriched['tracklist'];
        $parsed['officialCoverImage'] = $officialCover['coverImage'];
        $parsed['officialCoverUrl'] = $officialCover['coverUrl'];
        $parsed['officialCoverSource'] = $officialCover['source'];
        $parsed['officialCoverVisualVerified'] = $officialCover['visualVerified'];
        $parsed['officialCoverRejectedReason'] = $officialCover['rejectedReason'] ?? '';
        $parsed['matchedDatabase'] = $tier;
        $parsed['matchedDatabaseLabel'] = getDatabaseTierLabel($tier);

        sendJson($parsed);
    }

    // 1.5 Official Cover Matching
    if ($route === '/api/vinyl/official-cover') {
        $title = trim((string) ($body['title'] ?? ''));
        if ($title === '') {
            sendJson(['error' => '请先输入专辑名称再匹配官方封面。'], 400);
        }

        $refB64 = $body['referenceImageBase64'] ?? '';
        if (is_string($refB64) && strpos($refB64, ',') !== false) {
            $parts = explode(',', $refB64, 2);
            $refB64 = $parts[1];
        } else {
            $refB64 = is_string($refB64) ? $refB64 : '';
        }

        $official = findOfficialAlbumCover($apiKey, [
            'title' => $title,
            'artist' => trim((string) ($body['artist'] ?? '')),
            'year' => trim((string) ($body['year'] ?? '')),
            'isCompilation' => !empty($body['isCompilation']),
            'seriesName' => trim((string) ($body['seriesName'] ?? '')),
            'databaseTier' => normalizeDatabaseTier($body['databaseTier'] ?? 'top1'),
            'referenceImage' => $refB64 !== '' ? ['data' => $refB64, 'mimeType' => (string) ($body['referenceMimeType'] ?? 'image/jpeg')] : null,
        ], $ext);

        sendJson($official);
    }

    // 1.6 Enrich Music Links & Full Tracklist
    if ($route === '/api/vinyl/enrich') {
        $title = trim((string) ($body['title'] ?? ''));
        if ($title === '') {
            sendJson(['error' => '请先提供专辑名称再匹配平台链接与歌单。'], 400);
        }

        $enriched = enrichAlbumMetadata([
            'title' => $title,
            'artist' => trim((string) ($body['artist'] ?? '')),
            'year' => trim((string) ($body['year'] ?? '')),
            'isCompilation' => !empty($body['isCompilation']),
            'seriesName' => trim((string) ($body['seriesName'] ?? '')),
            'databaseTier' => normalizeDatabaseTier($body['databaseTier'] ?? 'top1'),
        ]);

        sendJson($enriched);
    }

    // 2. Artist Biography + Discography Checklist (supports name or cover image recognition)
    if ($route === '/api/artist/profile') {
        $artistName = trim((string) ($body['artistName'] ?? ''));
        $coverImage = $body['coverImage'] ?? '';
        $ownedTitles = $body['ownedTitles'] ?? [];
        $hasCover = is_string($coverImage) && strpos($coverImage, 'data:image') === 0;

        if ($artistName === '' && !$hasCover) {
            sendJson(['error' => '请提供艺术家名称或唱片封面图片。'], 400);
        }

        $ownedHint = '';
        if (is_array($ownedTitles) && !empty($ownedTitles)) {
            $ownedHint = '用户目前已收录该艺人的部分专辑：' . implode('、', $ownedTitles) . '。请确保核心专辑列表包含这些作品（保持准确的官方标准英文/原版专辑名称以便前端匹配），并补全该艺人其他具代表性的录音室专辑或经典现场专辑。';
        }

        $promptText = implode("\n", array_filter([
            $hasCover
                ? '请仔细观察这张唱片/黑胶封面图片，识别出封面对应的个人音乐人或乐队名称（若同时给出参考名称可一并核对），然后为黑胶唱片收藏家撰写该音乐人/乐队的完整中文档案资料。'
                : "请为黑胶唱片收藏家撰写关于音乐人/乐队「{$artistName}」的中文档案资料。",
            ($artistName !== '' && $hasCover) ? "参考名称：{$artistName}" : '',
            '需要包含以下内容：',
            '1. 基本生卒信息：birthDate（个人音乐人填准确出生日期，如 1926年5月26日；乐队填成立日期/年份，如 1960年成立）与 deathDate（已故音乐人填逝世日期，如 1991年9月28日；仍在世填“在世”；已解散乐队填解散年份，仍活跃填“活跃中”）。',
            '2. 生平故事与音乐经历：分段撰写其成长背景、音乐启蒙、风格演变与历史地位（内容真实扎实、富有温度），并列出 4 到 6 个关键生涯里程碑时间节点（milestones）。',
            '3. 完整核心专辑 Checklist（discography）：按发行年份从早到晚列出该艺人最核心的 8 到 18 张代表性专辑（以官方录音室专辑为主，可含极具代表性的经典现场专辑，每张标明准确原版专辑名、年份、类型及一句中文听点简评）。',
            $ownedHint,
        ]));

        $parts = [];
        if ($hasCover && strpos($coverImage, ',') !== false) {
            [$header, $b64] = explode(',', $coverImage, 2);
            $mime = 'image/jpeg';
            if (preg_match('/data:([^;]+);/', $header, $m)) {
                $mime = $m[1];
            }
            if ($b64 !== '') {
                $parts[] = ['inlineData' => ['mimeType' => $mime, 'data' => $b64]];
            }
        }
        $parts[] = ['text' => $promptText];

        $validProfile = null;
        $lastValidationError = '档案内容生成不完整，请点击刷新重试。';

        for ($attempt = 1; $attempt <= 2; $attempt++) {
            try {
                if ($ext !== null) {
                    $parsed = callExternalAiForJson(
                        $ext,
                        '你是专业音乐史档案编辑。必须严格输出纯 JSON 对象，严禁输出 markdown 代码块或省略号。',
                        $parts,
                        '{"name":"艺人名","origin":"国籍 · 乐手","birthDate":"1926年","deathDate":"在世","primaryGenres":["Jazz"],"biography":["段落1","段落2"],"milestones":[{"year":"1959","title":"标题","description":"描述"}],"discography":[{"title":"专辑名","year":"1959","type":"录音室专辑","description":"亮点"}]}'
                    );
                } else {
                    $aiRes = callGeminiWithRetry($apiKey, $geminiModel, [
                        'systemInstruction' => [
                            'parts' => [['text' => '你是专业音乐史档案编辑。必须严格输出符合 responseSchema 的纯 JSON。严禁在 JSON 字符串中输出任何思考过程、WAIT、Do NOT、markdown 代码块（```）或省略号（...）。即使艺人较为小众，也请据实撰写至少 2 段清晰完整的中文生平介绍与已知代表作。']]
                        ],
                        'contents' => [['role' => 'user', 'parts' => $parts]],
                        'generationConfig' => [
                            'thinkingConfig' => ['thinkingLevel' => 'LOW'],
                            'responseMimeType' => 'application/json',
                            'responseSchema' => [
                                'type' => 'OBJECT',
                                'properties' => [
                                    'name' => ['type' => 'STRING', 'description' => '艺人标准名称，不要包含多余说明'],
                                    'origin' => ['type' => 'STRING', 'description' => '国籍/出身地与身份，例如：美国 · 爵士乐手'],
                                    'birthDate' => ['type' => 'STRING', 'description' => '出生日期（如 1926年5月26日）或乐队成立年份'],
                                    'deathDate' => ['type' => 'STRING', 'description' => '死亡日期（如 1991年9月28日）、在世、或乐队解散年份/活跃中'],
                                    'primaryGenres' => ['type' => 'ARRAY', 'items' => ['type' => 'STRING'], 'description' => '主要音乐流派列表'],
                                    'biography' => ['type' => 'ARRAY', 'items' => ['type' => 'STRING'], 'description' => '2到4段完整中文生平故事与音乐风格演变叙述'],
                                    'milestones' => [
                                        'type' => 'ARRAY',
                                        'items' => [
                                            'type' => 'OBJECT',
                                            'properties' => [
                                                'year' => ['type' => 'STRING', 'description' => '年份或时期'],
                                                'title' => ['type' => 'STRING', 'description' => '事件标题'],
                                                'description' => ['type' => 'STRING', 'description' => '简短中文经历描述'],
                                            ],
                                            'required' => ['year', 'title', 'description'],
                                        ],
                                        'description' => '3到6个生涯关键经历节点',
                                    ],
                                    'discography' => [
                                        'type' => 'ARRAY',
                                        'items' => [
                                            'type' => 'OBJECT',
                                            'properties' => [
                                                'title' => ['type' => 'STRING', 'description' => '专辑或唱片名称'],
                                                'year' => ['type' => 'STRING', 'description' => '发行年份'],
                                                'type' => ['type' => 'STRING', 'description' => '专辑类型：录音室专辑、现场专辑 或 经典精选'],
                                                'description' => ['type' => 'STRING', 'description' => '一句中文专辑亮点与收碟理由'],
                                            ],
                                            'required' => ['title', 'year', 'type', 'description'],
                                        ],
                                        'description' => '按发行年份升序排列的核心唱片清单',
                                    ],
                                ],
                                'required' => ['name', 'origin', 'birthDate', 'deathDate', 'primaryGenres', 'biography', 'milestones', 'discography'],
                            ],
                        ],
                    ]);
                    $parsed = parseModelJson($aiRes['text']);
                }
                $bio = array_values(array_filter($parsed['biography'] ?? [], function ($p) {
                    return is_string($p) && trim($p) !== '';
                }));
                $discography = array_values(array_filter($parsed['discography'] ?? [], function ($d) {
                    return is_array($d) && !empty($d['title']) && !hasCorruptedText($d['title']);
                }));
                $hasCorruptedBio = false;
                foreach ($bio as $p) {
                    if (hasCorruptedText($p)) $hasCorruptedBio = true;
                }
                if (
                    empty($parsed['name']) ||
                    hasCorruptedText($parsed['name']) ||
                    hasCorruptedText($parsed['origin'] ?? '') ||
                    empty($bio) ||
                    empty($discography) ||
                    $hasCorruptedBio
                ) {
                    $lastValidationError = '艺术家档案返回异常内容，已拦截损坏结果，请重试。';
                    continue;
                }
                $parsed['biography'] = $bio;
                $parsed['discography'] = $discography;
                if (($parsed['origin'] ?? '') === '...') $parsed['origin'] = '';
                $validProfile = $parsed;
                break;
            } catch (Exception $e) {
                $lastValidationError = '艺术家档案解析失败，请点击重试。';
            }
        }

        if ($validProfile === null) {
            sendJson(['error' => $lastValidationError], 502);
        }
        sendJson($validProfile);
    }

    // 2.5 Various Artists Series Profile & Collection Table
    if ($route === '/api/series/profile') {
        $seriesName = trim((string) ($body['seriesName'] ?? ''));
        $albumTitle = trim((string) ($body['albumTitle'] ?? ''));
        $coverImage = $body['coverImage'] ?? '';
        $ownedTitles = $body['ownedTitles'] ?? [];

        $queryName = $seriesName !== '' ? $seriesName : $albumTitle;
        if ($queryName === '' && (!is_string($coverImage) || $coverImage === '')) {
            sendJson(['error' => '请提供系列名称、专辑名或封面图片。'], 400);
        }

        $ownedHint = '';
        if (is_array($ownedTitles) && !empty($ownedTitles)) {
            $ownedHint = '用户当前已收录该系列中的以下唱片：' . implode('、', $ownedTitles) . '。请在列表中使用准确官方原版名称以便自动勾选匹配。';
        }

        $hasCover = is_string($coverImage) && strpos($coverImage, 'data:image') === 0;
        $promptText = implode("\n", array_filter([
            '你是一位资深黑胶唱片档案管理员，擅长梳理 Various Artists 合辑系列与厂牌企划黑胶套装。',
            $hasCover
                ? '请仔细观察这张合辑黑胶封面图片，结合参考名称，先判断它属于哪一个黑胶合辑系列（Series），然后梳理出该系列的完整发行卷目列表，方便藏家按表格逐张集齐。'
                : "请为黑胶藏家整理合辑系列「{$queryName}」的档案资料与完整发行卷目列表，方便按表格逐张收集。",
            $queryName !== '' ? "系列/专辑参考名称：{$queryName}" : '',
            $ownedHint,
            '要求：',
            '1. seriesName 填写干净准确的系列总名称（去掉 Vol.1 等单个分卷号）。',
            '2. overview 写 2 到 3 段中文介绍，讲述该系列的策划背景、选曲美学、封面视觉特点与收藏价值。',
            '3. volumes 按发行顺序/卷号列出该系列全部核心发行（通常 3 到 25 卷），每项包含 volumeNumber（如 Vol. 1 / 2019 / No.01）、title（完整官方专辑名）、year（发行年份）、subtitle（编选人/副标题/主题，无则填常规说明）、highlights（一句中文亮点）。',
        ]));

        $parts = [];
        if ($hasCover && strpos($coverImage, ',') !== false) {
            [$header, $b64] = explode(',', $coverImage, 2);
            $mime = 'image/jpeg';
            if (preg_match('/data:([^;]+);/', $header, $m)) {
                $mime = $m[1];
            }
            if ($b64 !== '') {
                $parts[] = ['inlineData' => ['mimeType' => $mime, 'data' => $b64]];
            }
        }
        $parts[] = ['text' => $promptText];

        $validSeries = null;
        $lastError = '系列档案生成不完整，请重试。';

        for ($attempt = 1; $attempt <= 2; $attempt++) {
            try {
                if ($ext !== null) {
                    $parsed = callExternalAiForJson(
                        $ext,
                        '你是专业黑胶合辑系列档案编辑。严格输出合法纯 JSON，禁止输出思考过程或 markdown 代码块。',
                        $parts,
                        '{"seriesName":"系列总名","curatorOrLabel":"厂牌","eraAndStyle":"年代与风格","overview":["介绍1","介绍2"],"volumes":[{"volumeNumber":"Vol. 1","title":"专辑名","year":"2018","subtitle":"副标题","highlights":"亮点"}]}'
                    );
                } else {
                    $aiRes = callGeminiWithRetry($apiKey, $geminiModel, [
                        'systemInstruction' => [
                            'parts' => [['text' => '你是专业黑胶合辑系列档案编辑。严格按照 responseSchema 输出合法 JSON，禁止输出思考过程、WAIT、Do NOT 或 markdown 代码块。']]
                        ],
                        'contents' => [['role' => 'user', 'parts' => $parts]],
                        'generationConfig' => [
                            'thinkingConfig' => ['thinkingLevel' => 'LOW'],
                            'responseMimeType' => 'application/json',
                            'responseSchema' => [
                                'type' => 'OBJECT',
                                'properties' => [
                                    'seriesName' => ['type' => 'STRING', 'description' => '合辑系列总名称'],
                                    'curatorOrLabel' => ['type' => 'STRING', 'description' => '发行厂牌或策划机构，如 Light in the Attic / Late Night Tales'],
                                    'eraAndStyle' => ['type' => 'STRING', 'description' => '涵盖年代与核心音乐风格，如 1976–1986 · Japanese City Pop'],
                                    'overview' => ['type' => 'ARRAY', 'items' => ['type' => 'STRING'], 'description' => '2到3段中文系列背景与收藏价值介绍'],
                                    'volumes' => [
                                        'type' => 'ARRAY',
                                        'items' => [
                                            'type' => 'OBJECT',
                                            'properties' => [
                                                'volumeNumber' => ['type' => 'STRING', 'description' => '卷号或编号，如 Vol. 1、Part 2、2018版'],
                                                'title' => ['type' => 'STRING', 'description' => '该卷完整官方专辑名称'],
                                                'year' => ['type' => 'STRING', 'description' => '发行年份'],
                                                'subtitle' => ['type' => 'STRING', 'description' => '编选人（如 DJ/策展人）或分卷副标题'],
                                                'highlights' => ['type' => 'STRING', 'description' => '一句中文选曲亮点或收录价值说明'],
                                            ],
                                            'required' => ['volumeNumber', 'title', 'year', 'subtitle', 'highlights'],
                                        ],
                                        'description' => '按顺序排列的该系列完整发行清单',
                                    ],
                                ],
                                'required' => ['seriesName', 'curatorOrLabel', 'eraAndStyle', 'overview', 'volumes'],
                            ],
                        ],
                    ]);
                    $parsed = parseModelJson($aiRes['text']);
                }
                $overview = array_values(array_filter($parsed['overview'] ?? [], function ($p) {
                    return is_string($p) && trim($p) !== '';
                }));
                $volumes = array_values(array_filter($parsed['volumes'] ?? [], function ($v) {
                    return is_array($v) && !empty($v['title']) && !hasCorruptedText($v['title']);
                }));
                $badOverview = false;
                foreach ($overview as $p) {
                    if (hasCorruptedText($p)) $badOverview = true;
                }
                if (empty($parsed['seriesName']) || hasCorruptedText($parsed['seriesName']) || empty($overview) || empty($volumes) || $badOverview) {
                    $lastError = '系列清单返回异常内容，请重试。';
                    continue;
                }
                $parsed['overview'] = $overview;
                $parsed['volumes'] = $volumes;
                $validSeries = $parsed;
                break;
            } catch (Exception $e) {
                $lastError = '系列清单解析失败，请重试。';
            }
        }

        if ($validSeries === null) {
            sendJson(['error' => $lastError], 502);
        }
        sendJson($validSeries);
    }

    // 3. Vinyl Recommendations
    if ($route === '/api/vinyl/recommend') {
        $collection = $body['collection'] ?? [];
        $wishlistTitles = $body['wishlistTitles'] ?? [];
        if (!is_array($collection) || empty($collection)) {
            sendJson(['error' => '请先在藏品库中收录至少一张黑胶唱片。'], 400);
        }

        usort($collection, function ($a, $b) {
            return ((int) ($b['playCount'] ?? 0)) <=> ((int) ($a['playCount'] ?? 0));
        });

        $summaryLines = [];
        foreach (array_slice($collection, 0, 25) as $item) {
            $t = $item['title'] ?? '';
            $a = $item['artist'] ?? '';
            $y = !empty($item['year']) ? $item['year'] : '未知年份';
            $g = $item['genre'] ?? '';
            $p = (int) ($item['playCount'] ?? 0);
            $tags = !empty($item['moodTags']) && is_array($item['moodTags']) ? ', 标签: ' . implode('、', $item['moodTags']) : '';
            $summaryLines[] = "- 《{$t}》 / {$a} ({$y}, {$g}, 已聆听 {$p} 次{$tags})";
        }

        $excludeItems = [];
        foreach ($collection as $c) {
            $itemStr = trim((string) ($c['title'] ?? '')) . ' - ' . trim((string) ($c['artist'] ?? ''));
            if ($itemStr !== '-') {
                $excludeItems[$itemStr] = true;
            }
        }
        if (is_array($wishlistTitles)) {
            foreach ($wishlistTitles as $w) {
                $wStr = trim((string) $w);
                if ($wStr !== '') {
                    $excludeItems[$wStr] = true;
                }
            }
        }
        $excludeSlice = array_slice(array_keys($excludeItems), 0, 120);

        $promptText = implode("\n", [
            '你是一位懂品味的独立唱片店选碟顾问。请根据以下用户的黑胶藏品及聆听次数权重，为他推荐 5 张风格相近或精神共鸣、且具有黑胶收藏价值的真实专辑。',
            '优先参考「聆听次数较高」的唱片来把握用户当前最喜欢的听觉气质。',
            '绝对不要推荐以下已经拥有或已在想收清单中的专辑：',
            implode('；', $excludeSlice),
            '',
            '用户当前藏品与聆听记录：',
            implode("\n", $summaryLines),
        ]);

        if ($ext !== null) {
            $parsedRec = callExternalAiForJson(
                $ext,
                '你是黑胶唱片选碟顾问。严格输出合法纯 JSON，禁止输出思考过程或 markdown 代码块。',
                [['text' => $promptText]],
                '{"tasteInsight":"2句品味总结","recommendations":[{"title":"专辑名","artist":"艺人","year":"1978","genre":"Jazz","label":"厂牌","inspiredBy":"与《...》相似","reason":"推荐理由","keyTracks":["曲目1","曲目2"]}]}'
            );
            if (!is_array($parsedRec['recommendations'] ?? null) || empty($parsedRec['recommendations'])) {
                sendJson(['error' => 'AI 未返回有效的推荐专辑列表，请点击重试。'], 502);
            }
            sendJson($parsedRec);
        }

        $aiRes = callGeminiWithRetry($apiKey, $geminiModel, [
            'systemInstruction' => [
                'parts' => [['text' => '你是黑胶唱片选碟顾问。严格按照 responseSchema 输出合法 JSON，禁止输出思考过程、WAIT 或 markdown 代码块。']]
            ],
            'contents' => [['role' => 'user', 'parts' => [['text' => $promptText]]]],
            'generationConfig' => [
                'thinkingConfig' => ['thinkingLevel' => 'LOW'],
                'responseMimeType' => 'application/json',
                'responseSchema' => [
                    'type' => 'OBJECT',
                    'properties' => [
                        'tasteInsight' => ['type' => 'STRING', 'description' => '用2句话用中文总结用户当前的听歌品味与声音偏好画像'],
                        'recommendations' => [
                            'type' => 'ARRAY',
                            'items' => [
                                'type' => 'OBJECT',
                                'properties' => [
                                    'title' => ['type' => 'STRING', 'description' => '推荐专辑名称'],
                                    'artist' => ['type' => 'STRING', 'description' => '艺术家'],
                                    'year' => ['type' => 'STRING', 'description' => '发行年份'],
                                    'genre' => ['type' => 'STRING', 'description' => '流派'],
                                    'label' => ['type' => 'STRING', 'description' => '唱片厂牌'],
                                    'inspiredBy' => ['type' => 'STRING', 'description' => '关联到用户听过的哪张高播放专辑'],
                                    'reason' => ['type' => 'STRING', 'description' => '2句左右中文推荐理由，说明声音质感、编曲或氛围共鸣点'],
                                    'keyTracks' => ['type' => 'ARRAY', 'items' => ['type' => 'STRING'], 'description' => '2到3首推荐试听曲目'],
                                ],
                                'required' => ['title', 'artist', 'year', 'genre', 'label', 'inspiredBy', 'reason', 'keyTracks'],
                            ],
                        ],
                    ],
                    'required' => ['tasteInsight', 'recommendations'],
                ],
            ],
        ], 3, 22);

        $parsedRec = parseModelJson($aiRes['text']);
        if (!is_array($parsedRec['recommendations'] ?? null) || empty($parsedRec['recommendations'])) {
            sendJson(['error' => 'AI 未返回有效的推荐专辑列表，请点击重试。'], 502);
        }
        sendJson($parsedRec);
    }

    // 3b. Ambient AI Vinyl Picker (weather/geo/time/solar term/holiday)
    if ($route === '/api/vinyl/ambient-pick') {
        $collection = $body['collection'] ?? [];
        $excludeIds = is_array($body['excludeIds'] ?? null) ? $body['excludeIds'] : [];
        $coords = is_array($body['coords'] ?? null) ? $body['coords'] : [];
        $clientContext = is_array($body['clientContext'] ?? null) ? $body['clientContext'] : [];

        if (!is_array($collection) || empty($collection)) {
            sendJson(['error' => '请先在藏品库中收录至少一张黑胶唱片。'], 400);
        }

        $excludeMap = [];
        foreach ($excludeIds as $eid) {
            if (is_string($eid) && $eid !== '') {
                $excludeMap[$eid] = true;
            }
        }

        $candidates = [];
        foreach ($collection as $item) {
            $id = (string) ($item['id'] ?? '');
            if ($id !== '' && !isset($excludeMap[$id])) {
                $candidates[] = $item;
            }
        }
        if (empty($candidates)) {
            $candidates = $collection;
        }

        shuffle($candidates);
        $windowList = array_slice($candidates, 0, 36);

        $lat = isset($coords['lat']) && is_numeric($coords['lat']) ? (float) $coords['lat'] : null;
        $lon = isset($coords['lon']) && is_numeric($coords['lon']) ? (float) $coords['lon'] : null;
        $cityLabel = '';

        if ($lat === null || $lon === null || $lat < -90 || $lat > 90 || $lon < -180 || $lon > 180) {
            $lat = null;
            $lon = null;
            $rawIp = '';
            if (!empty($_SERVER['HTTP_X_FORWARDED_FOR'])) {
                $parts = explode(',', (string) $_SERVER['HTTP_X_FORWARDED_FOR']);
                $rawIp = trim($parts[0]);
            } elseif (!empty($_SERVER['REMOTE_ADDR'])) {
                $rawIp = trim((string) $_SERVER['REMOTE_ADDR']);
            }
            $isPrivate = ($rawIp === '' || $rawIp === '::1' || strpos($rawIp, '127.') === 0 || strpos($rawIp, '10.') === 0 || strpos($rawIp, '192.168.') === 0);
            $ipUrl = $isPrivate ? 'https://ipwho.is/' : ('https://ipwho.is/' . rawurlencode($rawIp));
            $ipRes = httpMultiGet([['url' => $ipUrl]], 3);
            if (!empty($ipRes[0]['body']) && (int) ($ipRes[0]['status'] ?? 0) === 200) {
                $ipJson = json_decode($ipRes[0]['body'], true);
                if (is_array($ipJson) && ($ipJson['success'] ?? true) !== false && isset($ipJson['latitude'], $ipJson['longitude'])) {
                    $lat = (float) $ipJson['latitude'];
                    $lon = (float) $ipJson['longitude'];
                    $cityParts = array_filter([trim((string) ($ipJson['city'] ?? '')), trim((string) ($ipJson['region'] ?? ''))]);
                    $cityLabel = implode(' ', array_slice($cityParts, 0, 2));
                }
            }
        } else {
            $geoUrl = 'https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=' . rawurlencode((string) $lat) . '&longitude=' . rawurlencode((string) $lon) . '&localityLanguage=zh';
            $geoRes = httpMultiGet([['url' => $geoUrl]], 2);
            if (!empty($geoRes[0]['body']) && (int) ($geoRes[0]['status'] ?? 0) === 200) {
                $geoJson = json_decode($geoRes[0]['body'], true);
                if (is_array($geoJson)) {
                    $c1 = trim((string) ($geoJson['city'] ?? $geoJson['locality'] ?? ''));
                    $c2 = trim((string) ($geoJson['principalSubdivision'] ?? ''));
                    $cityLabel = implode(' ', array_slice(array_filter([$c1, $c2]), 0, 2));
                }
            }
        }

        $weatherSummary = '未知天气';
        if ($lat !== null && $lon !== null) {
            $wUrl = 'https://api.open-meteo.com/v1/forecast?latitude=' . rawurlencode((string) $lat) . '&longitude=' . rawurlencode((string) $lon) . '&current=temperature_2m,weather_code,is_day&timezone=auto';
            $wRes = httpMultiGet([['url' => $wUrl]], 3);
            if (!empty($wRes[0]['body']) && (int) ($wRes[0]['status'] ?? 0) === 200) {
                $wJson = json_decode($wRes[0]['body'], true);
                $current = is_array($wJson['current'] ?? null) ? $wJson['current'] : [];
                $code = isset($current['weather_code']) ? (int) $current['weather_code'] : null;
                $temp = isset($current['temperature_2m']) && is_numeric($current['temperature_2m']) ? round((float) $current['temperature_2m']) . '°C' : '';
                $wText = '微风多云';
                if ($code === null) $wText = '气象平稳';
                elseif ($code === 0) $wText = '晴朗';
                elseif ($code <= 2) $wText = '少云';
                elseif ($code === 3) $wText = '阴天';
                elseif ($code === 45 || $code === 48) $wText = '有雾';
                elseif ($code >= 51 && $code <= 57) $wText = '细雨微蒙';
                elseif (($code >= 61 && $code <= 67) || ($code >= 80 && $code <= 82)) $wText = '雨天';
                elseif (($code >= 71 && $code <= 77) || $code === 85 || $code === 86) $wText = '降雪';
                elseif ($code >= 95) $wText = '雷阵雨';
                $weatherSummary = implode(' · ', array_filter([$wText, $temp]));
            }
        }

        $candidateLines = [];
        foreach ($windowList as $item) {
            $id = (string) ($item['id'] ?? '');
            $t = (string) ($item['title'] ?? '');
            $a = (string) ($item['artist'] ?? '');
            $y = !empty($item['year']) ? (string) $item['year'] : '未知';
            $g = !empty($item['genre']) ? (string) $item['genre'] : '未分类';
            $p = (int) ($item['playCount'] ?? 0);
            $tags = !empty($item['moodTags']) && is_array($item['moodTags'])
                ? ', 标签:' . implode('/', array_slice($item['moodTags'], 0, 4))
                : '';
            $candidateLines[] = "- id=\"{$id}\" | 《{$t}》 / {$a} ({$y}, {$g}, 已听{$p}次{$tags})";
        }

        $randomNonce = mt_rand(1, 9999);
        $promptText = implode("\n", [
            '请作为私人黑胶唱盘主理人，结合下方静默采集的此时此刻环境线索，从用户的真实藏品池中【带一点随缘与随机感地】挑出 1 张最适合当下播放的黑胶唱片。',
            "随机种子 #{$randomNonce}：请避免每次只选播放次数最高的唱片，多兼顾氛围契合度与被冷落的好碟。",
            '',
            '【此时环境线索（仅供你内部把握氛围，禁止直接复述规则）】',
            '- 当地时间：' . ($clientContext['localTime'] ?? '未知') . ' (' . ($clientContext['weekday'] ?? '') . ' · ' . ($clientContext['timeOfDay'] ?? '') . ')',
            '- 时区：' . ($clientContext['timezone'] ?? '未知'),
            '- 节气与节假日：' . ($clientContext['solarTerm'] ?? '') . ' / ' . ($clientContext['holiday'] ?? ''),
            '- 所在城市参考：' . ($cityLabel !== '' ? $cityLabel : '未知区域'),
            '- 实时天气：' . $weatherSummary,
            '',
            '【藏品候选池】',
            implode("\n", $candidateLines),
            '',
            '输出要求：',
            '1. selectedId 必须严格等于上述某一行的 id 字符串。',
            '2. blurb 用 2~3 句细腻有画面感的中文短评（65~120字），结合音乐质感营造此刻落针听唱片的氛围；绝对不要提及“算法、系统根据天气/定位/节气推荐、气温数字、经纬度”或解释选碟逻辑。',
        ]);

        if ($ext !== null) {
            $parsedPick = callExternalAiForJson(
                $ext,
                '你是黑胶私人选碟主理人。严格输出合法纯 JSON，禁止输出思考过程或 markdown 代码块。',
                [['text' => $promptText]],
                '{"selectedId":"候选列表里的id","blurb":"夜色渐沉时最适合把唱针轻轻落在这张唱片上。温润的模拟声底与舒缓律动会慢慢铺满房间，让时间在三十三又三分之一转的旋转里静下来。"}'
            );
        } else {
            $aiRes = callGeminiWithRetry($apiKey, $geminiModel, [
                'systemInstruction' => [
                    'parts' => [['text' => '你是黑胶私人选碟主理人。严格按照 responseSchema 输出合法 JSON，禁止输出思考过程或代码块。']]
                ],
                'contents' => [['role' => 'user', 'parts' => [['text' => $promptText]]]],
                'generationConfig' => [
                    'temperature' => 0.9,
                    'thinkingConfig' => ['thinkingLevel' => 'LOW'],
                    'responseMimeType' => 'application/json',
                    'responseSchema' => [
                        'type' => 'OBJECT',
                        'properties' => [
                            'selectedId' => ['type' => 'STRING', 'description' => '必须严格等于候选列表中的某一个 id'],
                            'blurb' => ['type' => 'STRING', 'description' => '65到120字的2到3句中文氛围与听感描述，不透露天气参数、定位或推荐方法'],
                        ],
                        'required' => ['selectedId', 'blurb'],
                    ],
                ],
            ], 3, 22);
            $parsedPick = parseModelJson($aiRes['text']);
        }

        $selectedId = (string) ($parsedPick['selectedId'] ?? '');
        $matched = null;
        foreach ($windowList as $item) {
            if ((string) ($item['id'] ?? '') === $selectedId) {
                $matched = $item;
                break;
            }
        }
        if ($matched === null) {
            foreach ($candidates as $item) {
                if ((string) ($item['id'] ?? '') === $selectedId) {
                    $matched = $item;
                    break;
                }
            }
        }
        if ($matched === null) {
            $matched = $windowList[0];
        }

        $blurb = trim((string) ($parsedPick['blurb'] ?? ''));
        if ($blurb === '') {
            $blurb = '此刻正好适合给转盘落针，听一段不赶时间的音乐。';
        }

        sendJson([
            'selectedId' => (string) ($matched['id'] ?? ''),
            'blurb' => $blurb,
        ]);
    }

    // 4. Album Search Summary
    if ($route === '/api/vinyl/search-summary') {
        $title = trim((string) ($body['title'] ?? ''));
        if ($title === '') {
            sendJson(['error' => '请先提供专辑名称。'], 400);
        }
        $artist = trim((string) ($body['artist'] ?? ''));
        $year = trim((string) ($body['year'] ?? ''));
        $label = trim((string) ($body['label'] ?? ''));
        $genre = trim((string) ($body['genre'] ?? ''));

        $searchQuery = trim($title . ' ' . $artist);
        $encoded = rawurlencode($searchQuery);
        $sources = [
            ['name' => 'Apple Music', 'url' => 'https://music.apple.com/search?term=' . $encoded],
            ['name' => 'Google 搜索', 'url' => 'https://www.google.com/search?q=' . rawurlencode($searchQuery . ' vinyl album')],
        ];

        $itunesHint = '';
        $itRes = httpMultiGet([
            'it' => 'https://itunes.apple.com/search?' . http_build_query(['term' => $searchQuery, 'entity' => 'album', 'limit' => 3]),
        ], 4);
        if (!empty($itRes['it']) && $itRes['it']['status'] === 200) {
            $itData = json_decode($itRes['it']['body'], true);
            $first = $itData['results'][0] ?? null;
            if (is_array($first)) {
                if (!empty($first['collectionViewUrl'])) {
                    $sources[0]['url'] = (string) $first['collectionViewUrl'];
                }
                $relDate = !empty($first['releaseDate']) ? substr((string) $first['releaseDate'], 0, 10) : ($year ?: '未知');
                $itunesHint = 'Apple Music 收录线索：《' . ($first['collectionName'] ?? $title) . '》 / ' . ($first['artistName'] ?? $artist) . '，发行日 ' . $relDate . '，流派 ' . ($first['primaryGenreName'] ?? ($genre ?: '未知')) . '，共 ' . ($first['trackCount'] ?? '若干') . ' 首。';
            }
        }

        $promptText = implode("\n", array_filter([
            "请为黑胶藏家整理专辑《{$title}》（艺人：" . ($artist ?: '未知') . ($year !== '' ? "，年份：{$year}" : '') . ($label !== '' ? "，厂牌：{$label}" : '') . ($genre !== '' ? "，流派：{$genre}" : '') . "）的「全网检索综合摘要」。",
            $itunesHint,
            '要求用简洁精准的中文输出以下 4 个字段（纯 JSON）：',
            '1. headline: 一句话专辑核心定位（15~28字）。',
            '2. overview: 2~3句发行背景、制作阵容或音乐风格历史评价（尽量具体真实）。',
            '3. pressingNotes: 1~2句黑胶压制版本、声音质感或收藏看点。',
            '4. listeningGuide: 1句适合搭配的聆听氛围、切入曲目或听感提示。',
        ]));

        if ($ext !== null) {
            $parsed = callExternalAiForJson(
                $ext,
                '你是黑胶唱片百科与检索编辑。严格输出合法纯 JSON，禁止输出 markdown 代码块。',
                [['text' => $promptText]],
                '{"headline":"一句话定位","overview":"2到3句发行背景","pressingNotes":"压片与音质特点","listeningGuide":"聆听建议"}'
            );
        } else {
            $aiRes = callGeminiWithRetry($apiKey, $geminiModel, [
                'systemInstruction' => [
                    'parts' => [['text' => '你是黑胶唱片百科与检索编辑。严格按照 responseSchema 输出合法 JSON，禁止输出思考过程或 markdown 代码块。']]
                ],
                'contents' => [['role' => 'user', 'parts' => [['text' => $promptText]]]],
                'generationConfig' => [
                    'thinkingConfig' => ['thinkingLevel' => 'LOW'],
                    'responseMimeType' => 'application/json',
                    'responseSchema' => [
                        'type' => 'OBJECT',
                        'properties' => [
                            'headline' => ['type' => 'STRING'],
                            'overview' => ['type' => 'STRING'],
                            'pressingNotes' => ['type' => 'STRING'],
                            'listeningGuide' => ['type' => 'STRING'],
                        ],
                        'required' => ['headline', 'overview', 'pressingNotes', 'listeningGuide'],
                    ],
                ],
            ]);
            $parsed = parseModelJson($aiRes['text']);
        }

        sendJson([
            'headline' => (string) ($parsed['headline'] ?? ($title . ' 专辑概览')),
            'overview' => (string) ($parsed['overview'] ?? ''),
            'pressingNotes' => (string) ($parsed['pressingNotes'] ?? ''),
            'listeningGuide' => (string) ($parsed['listeningGuide'] ?? ''),
            'searchQuery' => $searchQuery,
            'sources' => $sources,
            'generatedAt' => (int) round(microtime(true) * 1000),
        ]);
    }

    sendJson(['error' => 'Not found'], 404);
} catch (Throwable $e) {
    $code = (int) $e->getCode();
    sendJson(['error' => $e->getMessage()], ($code >= 400 && $code < 600) ? $code : 500);
}
