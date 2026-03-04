const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

class AuthTokenService {
    constructor({ tokenFilePath }) {
        this.tokenFilePath = tokenFilePath;
        this.currentToken = null;
    }

    async init() {
        await fs.promises.mkdir(path.dirname(this.tokenFilePath), { recursive: true });

        try {
            const existing = await fs.promises.readFile(this.tokenFilePath, 'utf8');
            const token = existing.trim();
            if (token) {
                this.currentToken = token;
                return token;
            }
        } catch (error) {
            // ignore missing token file
        }

        return this.rotate();
    }

    getToken() {
        if (!this.currentToken) {
            throw new Error('Pairing token has not been initialized');
        }
        return this.currentToken;
    }

    async rotate() {
        const next = crypto.randomBytes(24).toString('hex');
        this.currentToken = next;
        await fs.promises.writeFile(this.tokenFilePath, next, 'utf8');
        return next;
    }

    validate(token) {
        return !!token && token === this.currentToken;
    }
}

module.exports = AuthTokenService;
