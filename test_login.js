/**
 * Test script - Kiểm tra đăng nhập QLVB trực tiếp qua HTTP
 * Chạy: node test_login.js
 */
const https = require('https');
const http = require('http');
const { URL } = require('url');

const LOGIN_URL = 'https://qlvb.tuyenquang.gov.vn/qlvbdh/main?lang=vi';
const POST_URL = 'https://qlvb.tuyenquang.gov.vn/qlvbdh/main';
const USERNAME = 'cvvp1.sxd';
const PASSWORD = 'Sxd@2025';

const BASE_HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8',
};

// Cookie jar đơn giản
let cookieJar = {};

function parseCookies(setCookieHeader) {
    if (!setCookieHeader) return {};
    const cookies = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
    const result = {};
    for (const c of cookies) {
        const [pair] = c.split(';');
        const [k, v] = pair.split('=');
        if (k) result[k.trim()] = (v || '').trim();
    }
    return result;
}

function getCookieString() {
    return Object.entries(cookieJar).map(([k, v]) => `${k}=${v}`).join('; ');
}

function httpGet(url) {
    return new Promise((resolve, reject) => {
        const u = new URL(url);
        const options = {
            hostname: u.hostname,
            port: u.port || 443,
            path: u.pathname + u.search,
            method: 'GET',
            headers: {
                ...BASE_HEADERS,
                'Cookie': getCookieString(),
            }
        };

        const req = https.request(options, (res) => {
            // Lưu cookies
            const setCookie = res.headers['set-cookie'];
            if (setCookie) {
                Object.assign(cookieJar, parseCookies(setCookie));
            }

            let body = '';
            res.on('data', d => body += d);
            res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body, url }));
        });
        req.on('error', reject);
        req.setTimeout(15000, () => { req.destroy(); reject(new Error('Timeout')); });
        req.end();
    });
}

function httpPost(url, formData) {
    return new Promise((resolve, reject) => {
        const body = formData.toString();
        const u = new URL(url);
        const options = {
            hostname: u.hostname,
            port: u.port || 443,
            path: u.pathname + u.search,
            method: 'POST',
            headers: {
                ...BASE_HEADERS,
                'Content-Type': 'application/x-www-form-urlencoded',
                'Content-Length': Buffer.byteLength(body),
                'Cookie': getCookieString() + (getCookieString() ? '; ' : '') + 'isSubmit=true',
                'Referer': LOGIN_URL,
                'Origin': 'https://qlvb.tuyenquang.gov.vn',
            }
        };

        const req = https.request(options, (res) => {
            const setCookie = res.headers['set-cookie'];
            if (setCookie) Object.assign(cookieJar, parseCookies(setCookie));

            const redirectUrl = res.headers['location'];
            let responseBody = '';
            res.on('data', d => responseBody += d);
            res.on('end', () => resolve({
                status: res.statusCode,
                headers: res.headers,
                body: responseBody,
                redirectUrl,
                finalUrl: redirectUrl ? new URL(redirectUrl, url).href : url
            }));
        });
        req.on('error', reject);
        req.setTimeout(15000, () => { req.destroy(); reject(new Error('Timeout')); });
        req.write(body);
        req.end();
    });
}

function parseFormFields(html) {
    const fields = {};
    const inputRegex = /<input[^>]+>/gi;
    let match;
    while ((match = inputRegex.exec(html)) !== null) {
        const tag = match[0];
        const nameMatch = tag.match(/name=["']([^"']+)["']/);
        if (!nameMatch) continue;
        const valueMatch = tag.match(/value=["']([^"']*)["']/);
        const idMatch = tag.match(/id=["']([^"']+)["']/);
        const typeMatch = tag.match(/type=["']([^"']+)["']/);
        fields[nameMatch[1]] = {
            value: valueMatch ? valueMatch[1] : '',
            id: idMatch ? idMatch[1] : '',
            type: typeMatch ? typeMatch[1] : 'text'
        };
    }
    return fields;
}

async function testLogin() {
    console.log('=== TEST LOGIN QLVB ===\n');

    // Bước 1: GET trang login
    console.log('1. GET trang login...');
    let getResp;
    try {
        getResp = await httpGet(LOGIN_URL);
        console.log('   Status:', getResp.status);
        console.log('   Cookies nhận:', JSON.stringify(cookieJar));
        console.log('   HTML length:', getResp.body.length);
    } catch (e) {
        console.error('   LỖI GET:', e.message);
        return;
    }

    // Bước 2: Parse form
    const fields = parseFormFields(getResp.body);
    console.log('\n2. Form fields:');
    for (const [name, info] of Object.entries(fields)) {
        console.log(`   name="${name}" id="${info.id}" type="${info.type}" value="${info.value.substr(0, 30)}"`);
    }

    // Tìm field names
    let usernameField = null, passwordField = null, csrfName = null;
    for (const [name, info] of Object.entries(fields)) {
        if (info.id === 'userName') usernameField = name;
        if (info.id === 'passWord') passwordField = name;
        if (info.id === '') {
            // Hidden fields without id = possibly CSRF
            const n = name;
            if (n !== 'lang' && info.type === 'hidden' && info.value) {
                csrfName = n;
                console.log(`   CSRF field: "${name}" = "${info.value}"`);
            }
        }
    }

    console.log(`\n   Username field: "${usernameField}"`);
    console.log(`   Password field: "${passwordField}"`);

    // Bước 3: Build form data
    const formData = new URLSearchParams();
    for (const [name, info] of Object.entries(fields)) {
        if (info.type === 'submit' || info.type === 'button') continue;
        formData.append(name, info.value || '');
    }
    formData.set(usernameField || 'T3LbDc1XCBS.', USERNAME);
    formData.set(passwordField || 'DEtvDzTlDcO.', PASSWORD);
    formData.set('lang', 'vi');

    // Thêm submit button value
    formData.set('DzAYCBbw', 'Đăng nhập');

    console.log('\n3. POST data:');
    console.log('   ', formData.toString().replace(/DEtvDzTlDcO\.[^&]+/, 'DEtvDzTlDcO.=***'));

    // Bước 4: POST
    console.log('\n4. POST login...');
    let postResp;
    try {
        postResp = await httpPost(POST_URL, formData);
        console.log('   Status:', postResp.status);
        console.log('   Redirect:', postResp.redirectUrl || 'none');
        console.log('   Cookies sau POST:', JSON.stringify(cookieJar));
        console.log('   HTML length:', postResp.body.length);

        // Kiểm tra kết quả
        const bodyL = postResp.body.toLowerCase();
        if (bodyL.includes('đăng xuất') || bodyL.includes('logout') || bodyL.includes('vanbanDen') || bodyL.includes('treeMenu')) {
            console.log('\n✅ ĐĂNG NHẬP THÀNH CÔNG!');

            // Tìm URLs menu
            const inUrl = postResp.body.match(/href=["']([^"']*vanbanDen[^"']*)["']/i);
            const outUrl = postResp.body.match(/href=["']([^"']*vanbanDi[^"']*)["']/i);
            if (inUrl) console.log('   URL Văn bản đến:', inUrl[1]);
            if (outUrl) console.log('   URL Văn bản đi:', outUrl[1]);

        } else if (bodyL.includes('lỗi đăng nhập') || bodyL.includes('form_login_qlvb')) {
            console.log('\n❌ ĐĂNG NHẬP THẤT BẠI');

            // Tìm thông báo lỗi
            const errMatch = postResp.body.match(/id="errorLogin"[^>]*>([\s\S]*?)<\/div>/i);
            if (errMatch) {
                const errText = errMatch[1].replace(/<[^>]+>/g, '').trim();
                console.log('   Lỗi:', errText);
            }

            // Kiểm tra captcha
            if (postResp.body.includes('txtMaXacNhan') || postResp.body.includes('captcha')) {
                console.log('   → Server yêu cầu captcha!');

                // Tìm login_failed count
                const failedMatch = postResp.body.match(/login_failed=['"](\d+)['"]/);
                if (failedMatch) console.log('   → login_failed =', failedMatch[1]);
            }

            // Lưu HTML để debug
            require('fs').writeFileSync('/tmp/qlvb_response.html', postResp.body, 'utf8');
            console.log('\n   (Đã lưu HTML response vào /tmp/qlvb_response.html để debug)');

        } else {
            console.log('\n⚠️ KẾT QUẢ KHÔNG XÁC ĐỊNH - Redirect hoặc HTML khác');
            console.log('   First 500 chars:', postResp.body.substr(0, 500));
        }

    } catch (e) {
        console.error('   LỖI POST:', e.message);
    }
}

testLogin().catch(console.error);
