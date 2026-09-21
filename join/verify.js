(() => {
    'use strict';

    const form = document.getElementById('passphrase-form');
    const input = document.getElementById('passphrase');
    const button = document.getElementById('verify-button');
    const status = document.getElementById('verify-status');
    const verification = document.getElementById('verification');
    const result = document.getElementById('qr-result');
    const image = document.getElementById('qr-image');
    const download = document.getElementById('save-qr');
    let objectUrl = null;
    let activeRequest = null;

    function message(text, error = false) {
        status.textContent = text;
        status.classList.toggle('error', error);
    }

    function clearImage() {
        image.removeAttribute('src');
        download.removeAttribute('href');
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        objectUrl = null;
    }

    function reset() {
        if (activeRequest) activeRequest.abort();
        clearImage();
        input.value = '';
        result.hidden = true;
        verification.hidden = false;
        message('校园网和校外网络均可使用。');
    }

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (activeRequest) return;
        let passphrase = input.value.trim();
        if (!passphrase) {
            message('请填写搜索结果中第一个树洞的洞编号。', true);
            input.focus();
            return;
        }

        // The fixed username is public. Nginx verifies the secret on the server.
        // UTF-8 encoding also supports Chinese passphrases.
        let authorization = 'Basic ' + btoa(String.fromCharCode(...new TextEncoder().encode('join:' + passphrase)));
        passphrase = '';
        input.value = '';
        input.disabled = true;
        button.disabled = true;
        button.textContent = '正在验证…';
        form.setAttribute('aria-busy', 'true');
        message('正在验证口令…');
        const controller = new AbortController();
        activeRequest = controller;
        const timeout = setTimeout(() => controller.abort(), 20000);

        try {
            const response = await fetch('https://comb947.dedyn.io/qr.png', {
                headers: { Authorization: authorization },
                credentials: 'omit',
                cache: 'no-store',
                referrerPolicy: 'no-referrer',
                signal: controller.signal
            });
            authorization = '';
            if (response.status === 401 || response.status === 403) {
                message('口令不正确，请重新搜索并核对第一个树洞的洞编号。', true);
                return;
            }
            if (response.status === 429) {
                message('尝试次数较多，请稍等一分钟再试。', true);
                return;
            }
            if (!response.ok || !response.headers.get('Content-Type')?.startsWith('image/png')) {
                throw new Error('Image unavailable');
            }
            const blob = await response.blob();
            clearImage();
            objectUrl = URL.createObjectURL(blob);
            image.src = objectUrl;
            await image.decode();
            if (controller.signal.aborted) throw new DOMException('Request aborted', 'AbortError');
            download.href = objectUrl;
            verification.hidden = true;
            result.hidden = false;
            document.getElementById('qr-title').focus();
        } catch (error) {
            clearImage();
            message(error.name === 'AbortError'
                ? '连接超时，请稍后重新输入口令。'
                : '暂时无法加载二维码，请检查网络后重试。', true);
        } finally {
            authorization = '';
            clearTimeout(timeout);
            activeRequest = null;
            input.disabled = false;
            button.disabled = false;
            button.textContent = '验证并查看';
            form.removeAttribute('aria-busy');
            if (!verification.hidden) input.focus();
        }
    });

    document.getElementById('reset-button').addEventListener('click', () => {
        reset();
        input.focus();
    });
    // Do not persist credentials or an authenticated QR in browser storage/history.
    window.addEventListener('pagehide', reset);
})();
