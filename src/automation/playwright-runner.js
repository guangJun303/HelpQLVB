const { chromium, firefox } = require('playwright');

class PlaywrightRunner {
    constructor({ logger, sessionManager, qlvbAdapter }) {
        this.logger = logger;
        this.sessionManager = sessionManager;
        this.qlvbAdapter = qlvbAdapter;
        this.browserInstances = new Map();
    }

    async ensureContext(payload = {}) {
        const browserType = (payload.browser || 'chromium').toLowerCase();

        let browser = this.browserInstances.get(browserType);
        if (!browser) {
            if (browserType === 'firefox') {
                browser = await firefox.launch({ headless: true });
            } else {
                browser = await chromium.launch({ headless: true });
            }
            this.browserInstances.set(browserType, browser);
            this.sessionManager.setSession(browserType, {
                loggedIn: false,
                targetUrl: payload.targetUrl || 'https://qlvb.tuyenquang.gov.vn/qlvbdh/main?lang=vi',
            });
        }

        const context = await browser.newContext();
        const page = await context.newPage();
        const targetUrl = payload.targetUrl || 'https://qlvb.tuyenquang.gov.vn/qlvbdh/main?lang=vi';
        await page.goto(targetUrl, { waitUntil: 'domcontentloaded' });

        return { browserType, context, page, targetUrl };
    }

    async runWithPage(payload, fn) {
        const scope = await this.ensureContext(payload);
        try {
            return await fn(scope.page);
        } finally {
            await scope.context.close();
        }
    }

    async readDocuments(payload = {}) {
        return this.runWithPage(payload, async (page) =>
            this.qlvbAdapter.readDocuments({ url: page.url() }, payload),
        );
    }

    async searchDocuments(payload = {}) {
        return this.runWithPage(payload, async (page) =>
            this.qlvbAdapter.searchDocuments({ url: page.url() }, payload),
        );
    }

    async downloadDocuments(payload = {}) {
        return this.runWithPage(payload, async (page) =>
            this.qlvbAdapter.downloadDocuments({ url: page.url() }, payload),
        );
    }

    async updateDocument(payload = {}) {
        return this.runWithPage(payload, async (page) =>
            this.qlvbAdapter.updateDocument({ url: page.url() }, payload),
        );
    }

    async refreshNotifications(payload = {}) {
        return this.runWithPage(payload, async (page) =>
            this.qlvbAdapter.refreshNotifications({ url: page.url() }, payload),
        );
    }

    async dispose() {
        for (const browser of this.browserInstances.values()) {
            await browser.close();
        }
        this.browserInstances.clear();
    }
}

module.exports = PlaywrightRunner;
