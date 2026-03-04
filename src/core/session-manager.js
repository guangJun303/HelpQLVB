class SessionManager {
    constructor({ logger }) {
        this.logger = logger;
        this.sessions = new Map();
    }

    getSession(browser = 'chromium') {
        return this.sessions.get(browser) || null;
    }

    setSession(browser, session) {
        this.sessions.set(browser, {
            browser,
            createdAt: new Date().toISOString(),
            ...session,
        });
        this.logger.info('session.updated', { browser });
    }

    clearSession(browser) {
        this.sessions.delete(browser);
        this.logger.info('session.cleared', { browser });
    }

    getStatus() {
        return {
            activeCount: this.sessions.size,
            sessions: [...this.sessions.values()].map((session) => ({
                browser: session.browser,
                createdAt: session.createdAt,
                loggedIn: !!session.loggedIn,
                targetUrl: session.targetUrl || null,
            })),
        };
    }
}

module.exports = SessionManager;
