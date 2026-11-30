<?php
/**
 * GrooveLog PHP API Proxy for Bluehost / Apache Shared Hosting
 * Compatible with PHP 7.4 - 8.3 (uses cURL + JSON, zero Composer dependencies).
 */

@set_time_limit(60);
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, X-Gemini-Api-Key');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if (file_exists(__DIR__ . '/config.php')) {
    require_once __DIR__ . '/config.php';
}

define('PRIMARY_MODEL_ID', 'gemini-3.5-flash-lite');
define('FALLBACK_MODEL_ID', 'gemini-3.1-flash-lite');
define('RECOMMEND_MODEL_ID', 'gemini-4-hydrogen');

function sendJson($data, int $status = 200): void {
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function getHeaderApiKey(): string {
    if (!empty($_SERVER['HTTP_X_GEMINI_API_KEY'])) {
        return trim((string) $_SERVER['HTTP_X_GEMINI_API_KEY']);
    }
    if (function_exists('getallheaders')) {
        $headers = getallheaders();
        if (is_array($headers)) {
            foreach ($headers as $name => $val) {
                if (strtolower((string) $name) === 'x-gemini-api-key' && is_string($val)) {
                    return trim($val);
                }
            }
        }
    }
    return '';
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
            'error' => 'GEMINI_API_KEY 未配置：请在页面顶部「本地备份」旁的「API 接口」填入你自己的 Gemini API Key，或在空间的 /api/config.php 中配置服务端密钥。'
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

function parseModelJson(?string $rawText): array {
    $cleaned = trim((string) $rawText);
    $cleaned = preg_replace('/^```(?:json)?\s*/i', '', $cleaned);
    $cleaned = preg_replace('/\s*```$/i', '', $cleaned);
    $cleaned = trim($cleaned);
    if ($cleaned === '') {
        return [];
    }
    $decoded = json_decode($cleaned, true);
    if (!is_array($decoded)) {
        throw new Exception('AI 返回格式解析失败，请点击重试。', 502);
    }
    return $decoded;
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

function callGeminiWithRetry(string $apiKey, string $model, array $payload, int $maxAttempts = 3): array {
    $usingFallback = false;
    $lastMessage = 'AI 服务暂时不可用，请稍后重试。';
    $lastStatus = 500;

    for ($attempt = 1; $attempt <= $maxAttempts; $attempt++) {
        $activeModel = $usingFallback ? FALLBACK_MODEL_ID : $model;
        $activePayload = $payload;
        if ($usingFallback && isset($activePayload['generationConfig']['thinkingConfig'])) {
            unset($activePayload['generationConfig']['thinkingConfig']);
        }

        $url = 'https://generativelanguage.googleapis.com/v1beta/models/' . rawurlencode($activeModel) . ':generateContent';
        $res = httpPostJson($url, [
            'Content-Type: application/json',
            'x-goog-api-key: ' . $apiKey,
            'User-Agent: aistudio-build',
        ], $activePayload, 45);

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
        $lastStatus = $res['status'] > 0 ? $res['status'] : 500;
        $lastMessage = is_string($rawErrMsg) ? $rawErrMsg : 'AI 请求失败';

        $isQuota = ($lastStatus === 429 || strpos($lastMessage, 'RESOURCE_EXHAUSTED') !== false || strpos($lastMessage, '429') !== false);
        $isTransient = ($res['errno'] !== 0 || $lastStatus === 503 || strpos($lastMessage, 'UNAVAILABLE') !== false || strpos($lastMessage, 'high demand') !== false);

        if ($isQuota && !$usingFallback && $model !== FALLBACK_MODEL_ID) {
            $usingFallback = true;
            usleep(1200000);
            continue;
        }

        if ((!$isTransient && !$isQuota) || $attempt === $maxAttempts) {
            [$status, $friendly] = extractApiError($lastMessage, $lastStatus);
            throw new Exception($friendly, $status);
        }

        $delayUs = $isQuota ? (2200000 * $attempt) : (900000 * $attempt);
        usleep($delayUs);
    }

    [$status, $friendly] = extractApiError($lastMessage, $lastStatus);
    throw new Exception($friendly, $status);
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

function verifyVisualCoverMatch(string $apiKey, array $referenceImage, array $candidates): array {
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

function findOfficialAlbumCover(string $apiKey, array $input): array {
    $title = trim((string) ($input['title'] ?? ''));
    if ($title === '') {
        return ['coverImage' => '', 'coverUrl' => '', 'source' => '', 'visualVerified' => false];
    }

    $cleanTitle = cleanSearchTerm($title) ?: $title;
    $rawArtist = (string) ($input['artist'] ?? '');
    $cleanArtist = isVariousArtistsQuery($rawArtist) ? '' : cleanSearchTerm($rawArtist);
    $term = trim($cleanTitle . ' ' . $cleanArtist);
    if ($term === '') {
        return ['coverImage' => '', 'coverUrl' => '', 'source' => '', 'visualVerified' => false];
    }

    $hasCJK = preg_match('/[\x{3040}-\x{30ff}\x{4e00}-\x{9fff}]/u', $title . ' ' . $rawArtist) === 1;
    $hasRef = !empty($input['referenceImage']['data']);

    $searchReqs = [
        'itunes_us' => 'https://itunes.apple.com/search?' . http_build_query(['term' => $term, 'entity' => 'album', 'limit' => 8, 'country' => 'US']),
        'itunes_gb' => 'https://itunes.apple.com/search?' . http_build_query(['term' => $term, 'entity' => 'album', 'limit' => 8, 'country' => 'GB']),
        'deezer' => 'https://api.deezer.com/search/album?' . http_build_query(['q' => $term, 'limit' => 8]),
    ];
    if ($hasCJK) {
        $searchReqs['itunes_jp'] = 'https://itunes.apple.com/search?' . http_build_query(['term' => $term, 'entity' => 'album', 'limit' => 8, 'country' => 'JP']);
    }

    $responses = httpMultiGet($searchReqs, 5);
    $dedup = [];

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

    $pool = array_values($dedup);
    usort($pool, function ($a, $b) {
        return $b['score'] <=> $a['score'];
    });

    // MusicBrainz + Cover Art Archive fallback for vinyl-only editions
    if (count($pool) < 3 || $hasRef) {
        $mbRes = httpMultiGet([
            'mb' => [
                'url' => 'https://musicbrainz.org/ws/2/release/?' . http_build_query(['query' => $term, 'fmt' => 'json', 'limit' => 6]),
                'headers' => ['User-Agent: GrooveLog/1.0 (https://groovelog.local)'],
            ]
        ], 4);
        if (isset($mbRes['mb']) && $mbRes['mb']['status'] === 200) {
            $mbData = json_decode($mbRes['mb']['body'], true);
            $headReqs = [];
            $mbMeta = [];
            foreach ($mbData['releases'] ?? [] as $rel) {
                if (empty($rel['id']) || empty($rel['title'])) continue;
                $names = [];
                foreach ($rel['artist-credit'] ?? [] as $ac) {
                    if (!empty($ac['name'])) $names[] = $ac['name'];
                }
                $artistName = implode(' ', $names);
                $score = scoreAlbumCandidate($input, (string) $rel['title'], $artistName, (string) ($rel['date'] ?? ''), $hasRef);
                if ($score >= 60 && count($headReqs) < 3) {
                    $rid = (string) $rel['id'];
                    $previewUrl = "https://coverartarchive.org/release/{$rid}/front-250";
                    $headReqs[$rid] = ['url' => $previewUrl, 'method' => 'HEAD'];
                    $mbMeta[$rid] = ['title' => (string) $rel['title'], 'artist' => $artistName, 'score' => $score];
                }
            }
            if (!empty($headReqs)) {
                $heads = httpMultiGet($headReqs, 4);
                foreach ($heads as $rid => $h) {
                    if ($h['status'] >= 200 && $h['status'] < 300) {
                        $hdUrl = "https://coverartarchive.org/release/{$rid}/front-1200";
                        if (!isset($dedup[$hdUrl])) {
                            $dedup[$hdUrl] = [
                                'previewUrl' => $h['effectiveUrl'] ?: "https://coverartarchive.org/release/{$rid}/front-250",
                                'hdUrl' => $hdUrl,
                                'score' => $mbMeta[$rid]['score'],
                                'source' => 'Cover Art Archive',
                                'title' => $mbMeta[$rid]['title'],
                                'artist' => $mbMeta[$rid]['artist'],
                            ];
                        }
                    }
                }
                $pool = array_values($dedup);
                usort($pool, function ($a, $b) {
                    return $b['score'] <=> $a['score'];
                });
            }
        }
    }

    if (empty($pool)) {
        return [
            'coverImage' => '',
            'coverUrl' => '',
            'source' => '',
            'visualVerified' => false,
            'rejectedReason' => '未检索到匹配的官方专辑封面。',
        ];
    }

    $chosen = null;
    $rejectedReason = '';
    $visualVerified = false;

    if ($hasRef) {
        $check = verifyVisualCoverMatch($apiKey, $input['referenceImage'], $pool);
        $chosen = $check['matched'];
        $rejectedReason = $check['reason'];
        $visualVerified = ($chosen !== null);
    } else {
        $chosen = $pool[0];
    }

    if ($chosen === null) {
        return [
            'coverImage' => '',
            'coverUrl' => '',
            'source' => '',
            'visualVerified' => false,
            'rejectedReason' => $rejectedReason !== '' ? $rejectedReason : '未找到与您拍摄画面一致的高清官方封面，已拒绝使用同名或异版图片替代。',
        ];
    }

    $imgDownloads = httpMultiGet([
        'hd' => ['url' => $chosen['hdUrl'], 'headers' => ['Accept: image/*', 'User-Agent: GrooveLog/1.0']],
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
            'prev' => ['url' => $chosen['previewUrl'], 'headers' => ['Accept: image/*', 'User-Agent: GrooveLog/1.0']],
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
    $title = trim((string) ($input['title'] ?? ''));
    if ($title === '') {
        return ['musicLinks' => new stdClass(), 'tracklist' => []];
    }

    $cleanTitle = cleanSearchTerm($title) ?: $title;
    $rawArtist = (string) ($input['artist'] ?? '');
    $cleanArtist = isVariousArtistsQuery($rawArtist) ? '' : cleanSearchTerm($rawArtist);
    $term = trim($cleanTitle . ' ' . $cleanArtist);
    if ($term === '') {
        return ['musicLinks' => new stdClass(), 'tracklist' => []];
    }

    $hasCJK = preg_match('/[\x{3040}-\x{30ff}\x{4e00}-\x{9fff}]/u', $title . ' ' . $rawArtist) === 1;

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

    // NetEase Cloud Music search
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

    // QQ Music search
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

    // 1. Pick best iTunes match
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

    // 2. Pick best NetEase match
    $neteaseUrl = '';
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

    // 3. Pick best QQ Music match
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
        }
    }

    // 4. Fetch tracklist from iTunes Lookup, QQ Music album detail, or Deezer
    $tracklist = [];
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
        }
    }

    if (empty($tracklist)) {
        $dzSearch = httpMultiGet([
            'dz' => 'https://api.deezer.com/search/album?' . http_build_query(['q' => $term, 'limit' => 5]),
        ], 4);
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
                ], 4);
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
                }
            }
        }
    }

    $encodedTerm = rawurlencode($term);
    $appleUrl = ($bestItunes !== null && $bestItunes['url'] !== '')
        ? $bestItunes['url']
        : ('https://music.apple.com/search?term=' . $encodedTerm);
    if ($neteaseUrl === '') {
        $neteaseUrl = 'https://music.163.com/#/search/m/?s=' . $encodedTerm . '&type=10';
    }
    $qqFinalUrl = $qqMid !== ''
        ? ('https://y.qq.com/n/ryqq/albumDetail/' . $qqMid)
        : ('https://y.qq.com/n/ryqq/search?w=' . $encodedTerm . '&t=album');

    return [
        'musicLinks' => [
            'appleMusic' => $appleUrl,
            'netease' => $neteaseUrl,
            'qqMusic' => $qqFinalUrl,
        ],
        'tracklist' => $tracklist,
    ];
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

try {
    if ($route === '/api/health') {
        sendJson(['ok' => true, 'runtime' => 'php']);
    }

    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        sendJson(['error' => 'Method not allowed'], 405);
    }

    $headerKey = getHeaderApiKey();
    $apiKey = getApiKey();
    $body = getJsonBody();

    // 0. Test API Key & Connectivity
    if ($route === '/api/config/test') {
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

        $aiRes = callGeminiWithRetry($apiKey, PRIMARY_MODEL_ID, [
            'systemInstruction' => [
                'parts' => [['text' => '你是专业黑胶唱片档案管理员。严格按照 responseSchema 输出合法 JSON，禁止在任何字段中输出思考过程、WAIT、markdown 代码块或省略号占位符。']]
            ],
            'contents' => [[
                'role' => 'user',
                'parts' => [
                    ['inlineData' => ['mimeType' => $mimeType, 'data' => $imageBase64]],
                    ['text' => implode("\n", $promptLines)],
                ],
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
        if (hasCorruptedText($parsed['title'] ?? '') || hasCorruptedText($parsed['artist'] ?? '')) {
            sendJson(['error' => '封面识别返回格式异常，请点击重试识别。'], 502);
        }

        $enrichInput = [
            'title' => (string) ($parsed['title'] ?? ''),
            'artist' => (string) ($parsed['artist'] ?? ''),
            'year' => (string) ($parsed['year'] ?? ''),
            'isCompilation' => !empty($parsed['isCompilation']),
            'seriesName' => (string) ($parsed['seriesName'] ?? ''),
        ];

        $officialCover = findOfficialAlbumCover($apiKey, array_merge($enrichInput, [
            'referenceImage' => ['data' => $imageBase64, 'mimeType' => $mimeType],
        ]));
        $enriched = enrichAlbumMetadata($enrichInput);

        $parsed['musicLinks'] = $enriched['musicLinks'];
        $parsed['tracklist'] = $enriched['tracklist'];
        $parsed['officialCoverImage'] = $officialCover['coverImage'];
        $parsed['officialCoverUrl'] = $officialCover['coverUrl'];
        $parsed['officialCoverSource'] = $officialCover['source'];
        $parsed['officialCoverVisualVerified'] = $officialCover['visualVerified'];
        $parsed['officialCoverRejectedReason'] = $officialCover['rejectedReason'] ?? '';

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
            'referenceImage' => $refB64 !== '' ? ['data' => $refB64, 'mimeType' => (string) ($body['referenceMimeType'] ?? 'image/jpeg')] : null,
        ]);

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
        ]);

        sendJson($enriched);
    }

    // 2. Artist Biography + Discography Checklist
    if ($route === '/api/artist/profile') {
        $artistName = trim((string) ($body['artistName'] ?? ''));
        $ownedTitles = $body['ownedTitles'] ?? [];
        if ($artistName === '') {
            sendJson(['error' => '请提供艺术家名称。'], 400);
        }

        $ownedHint = '';
        if (is_array($ownedTitles) && !empty($ownedTitles)) {
            $ownedHint = '用户目前已收录该艺人的部分专辑：' . implode('、', $ownedTitles) . '。请确保核心专辑列表包含这些作品（保持准确的官方标准英文/原版专辑名称以便前端匹配），并补全该艺人其他具代表性的录音室专辑或经典现场专辑。';
        }

        $promptText = implode("\n", array_filter([
            "请为黑胶唱片收藏家撰写关于音乐人/乐队「{$artistName}」的中文档案资料。",
            '需要包含以下内容：',
            '1. 基本生卒信息：birthDate（个人音乐人填准确出生日期，如 1926年5月26日；乐队填成立日期/年份，如 1960年成立）与 deathDate（已故音乐人填逝世日期，如 1991年9月28日；仍在世填“在世”；已解散乐队填解散年份，仍活跃填“活跃中”）。',
            '2. 生平故事与音乐经历：分段撰写其成长背景、音乐启蒙、风格演变与历史地位（内容真实扎实、富有温度），并列出 4 到 6 个关键生涯里程碑时间节点（milestones）。',
            '3. 完整核心专辑 Checklist（discography）：按发行年份从早到晚列出该艺人最核心的 8 到 18 张代表性专辑（以官方录音室专辑为主，可含极具代表性的经典现场专辑，每张标明准确原版专辑名、年份、类型及一句中文听点简评）。',
            $ownedHint,
        ]));

        $validProfile = null;
        $lastValidationError = '档案内容生成不完整，请点击刷新重试。';

        for ($attempt = 1; $attempt <= 2; $attempt++) {
            $aiRes = callGeminiWithRetry($apiKey, PRIMARY_MODEL_ID, [
                'systemInstruction' => [
                    'parts' => [['text' => '你是专业音乐史档案编辑。必须严格输出符合 responseSchema 的纯 JSON。严禁在 JSON 字符串中输出任何思考过程、WAIT、Do NOT、markdown 代码块（```）或省略号（...）。即使艺人较为小众，也请据实撰写至少 2 段清晰完整的中文生平介绍与已知代表作。']]
                ],
                'contents' => [['role' => 'user', 'parts' => [['text' => $promptText]]]],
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

            try {
                $parsed = parseModelJson($aiRes['text']);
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
            $aiRes = callGeminiWithRetry($apiKey, PRIMARY_MODEL_ID, [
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

            try {
                $parsed = parseModelJson($aiRes['text']);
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
            $excludeItems[] = ($c['title'] ?? '') . ' - ' . ($c['artist'] ?? '');
        }
        if (is_array($wishlistTitles)) {
            foreach ($wishlistTitles as $w) {
                $excludeItems[] = (string) $w;
            }
        }

        $promptText = implode("\n", [
            '你是一位懂品味的独立唱片店选碟顾问。请根据以下用户的黑胶藏品及聆听次数权重，为他推荐 5 张风格相近或精神共鸣、且具有黑胶收藏价值的真实专辑。',
            '优先参考「聆听次数较高」的唱片来把握用户当前最喜欢的听觉气质。',
            '绝对不要推荐以下已经拥有或已在想收清单中的专辑：',
            implode('；', $excludeItems),
            '',
            '用户当前藏品与聆听记录：',
            implode("\n", $summaryLines),
        ]);

        $aiRes = callGeminiWithRetry($apiKey, RECOMMEND_MODEL_ID, [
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
        ]);

        sendJson(parseModelJson($aiRes['text']));
    }

    sendJson(['error' => 'Not found'], 404);
} catch (Exception $e) {
    $code = (int) $e->getCode();
    sendJson(['error' => $e->getMessage()], ($code >= 400 && $code < 600) ? $code : 500);
}
