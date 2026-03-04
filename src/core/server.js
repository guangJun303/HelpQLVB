const http = require('http');
const WebSocket = require('ws');

class ControlServer {
    constructor({ logger, authTokenService, commandBus, host = '127.0.0.1', port = 18977 }) {
        this.logger = logger;
        this.authTokenService = authTokenService;
        this.commandBus = commandBus;
        this.host = host;
        this.port = port;
        this.server = null;
        this.wss = null;
    }

    async start() {
        this.server = http.createServer((req, res) => {
            if (req.url === '/health') {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: true, service: 'helpqlvb-desktop-brain' }));
                return;
            }

            res.writeHead(404, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: 'Not found' }));
        });

        this.wss = new WebSocket.Server({ server: this.server, path: '/control' });
        this.wss.on('connection', (socket) => this.handleSocket(socket));

        await new Promise((resolve, reject) => {
            this.server.once('error', reject);
            this.server.listen(this.port, this.host, resolve);
        });

        this.logger.info('control_server.started', { host: this.host, port: this.port });
    }

    async stop() {
        if (this.wss) {
            this.wss.clients.forEach((client) => client.close());
            this.wss.close();
        }

        if (this.server) {
            await new Promise((resolve) => this.server.close(() => resolve()));
        }

        this.logger.info('control_server.stopped');
    }

    getPort() {
        return this.port;
    }

    handleSocket(socket) {
        socket.send(
            JSON.stringify({
                type: 'WELCOME',
                message: 'Connected to HelpQLVB Desktop Brain',
            }),
        );

        socket.on('message', async (payload) => {
            let message = null;
            try {
                message = JSON.parse(payload.toString());
            } catch (error) {
                socket.send(JSON.stringify({ ok: false, error: 'Invalid JSON payload' }));
                return;
            }

            const token = message.token || '';
            if (!this.authTokenService.validate(token)) {
                socket.send(JSON.stringify({ ok: false, id: message.id || null, error: 'Invalid pairing token' }));
                return;
            }

            try {
                const response = await this.commandBus.execute({
                    id: message.id || `${Date.now()}`,
                    command: message.command,
                    payload: message.payload || {},
                    meta: message.meta || {},
                });

                socket.send(JSON.stringify(response));
            } catch (error) {
                socket.send(
                    JSON.stringify({
                        ok: false,
                        id: message.id || null,
                        command: message.command || null,
                        error: error.message,
                    }),
                );
            }
        });
    }
}

module.exports = ControlServer;
