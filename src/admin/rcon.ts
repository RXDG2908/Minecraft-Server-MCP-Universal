import net from 'node:net';

const TYPE_AUTH = 3;
const TYPE_COMMAND = 2;

interface Pending {
  id: number;
  chunks: string[];
  resolve: (value: string) => void;
  reject: (err: Error) => void;
  idleTimer?: ReturnType<typeof setTimeout>;
  hardTimer: ReturnType<typeof setTimeout>;
}

/**
 * Minimal Source-RCON client for Minecraft Java servers.
 * Commands are serialized; fragmented responses are joined using a short idle window.
 */
export class RconClient {
  private socket: net.Socket | null = null;
  private buffer = Buffer.alloc(0);
  private nextId = 1;
  private pending: Pending | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private authed = false;

  constructor(
    private host: string,
    private port: number,
    private password: string,
    private timeoutMs = 5000
  ) {}

  setCredentials(host: string, port: number, password: string): void {
    if (host !== this.host || port !== this.port || password !== this.password) {
      this.close();
      this.host = host;
      this.port = port;
      this.password = password;
    }
  }

  isConnected(): boolean {
    return this.socket !== null && this.authed;
  }

  close(): void {
    this.socket?.destroy();
    this.socket = null;
    this.authed = false;
    this.buffer = Buffer.alloc(0);
  }

  /** Largest command body the vanilla RCON server accepts; longer packets make it drop the connection. */
  static readonly MAX_COMMAND_BYTES = 1446;

  /** Run a console command (without leading slash) and return the server's reply. */
  send(command: string): Promise<string> {
    const bytes = Buffer.byteLength(command.replace(/^\//, ''), 'utf8');
    if (bytes > RconClient.MAX_COMMAND_BYTES) {
      return Promise.reject(new Error(`Command is ${bytes} bytes but RCON accepts at most ${RconClient.MAX_COMMAND_BYTES}. Shorten it, or install McpBridge (bridge-install) so long commands are sent through the plugin.`));
    }
    const run = async () => {
      await this.ensureConnected();
      return this.request(TYPE_COMMAND, command.replace(/^\//, ''));
    };
    const result = this.queue.then(run, run);
    this.queue = result.catch(() => undefined);
    return result;
  }

  private async ensureConnected(): Promise<void> {
    if (this.socket && this.authed) return;
    this.close();
    if (!this.password) {
      throw new Error('RCON password is empty. Enable RCON in server.properties (enable-rcon=true, rcon.password=...).');
    }

    await new Promise<void>((resolve, reject) => {
      const socket = net.createConnection({ host: this.host, port: this.port });
      const fail = (err: Error) => {
        socket.destroy();
        reject(new Error(`RCON connection to ${this.host}:${this.port} failed: ${err.message}`));
      };
      socket.setTimeout(this.timeoutMs, () => fail(new Error('timeout')));
      socket.once('error', fail);
      socket.once('connect', () => {
        socket.setTimeout(0);
        socket.removeListener('error', fail);
        socket.on('error', () => this.close());
        socket.on('close', () => {
          this.pending?.reject(new Error('RCON connection closed'));
          this.pending = null;
          this.socket = null;
          this.authed = false;
        });
        socket.on('data', (data: Buffer) => this.onData(data));
        this.socket = socket;
        resolve();
      });
    });

    try {
      await this.request(TYPE_AUTH, this.password, true);
      this.authed = true;
    } catch (err) {
      this.close();
      throw err;
    }
  }

  private request(type: number, body: string, isAuth = false): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      if (!this.socket) {
        reject(new Error('RCON not connected'));
        return;
      }
      const id = this.nextId++;
      if (this.nextId > 0x7fffffff) this.nextId = 1;

      const pending: Pending = {
        id,
        chunks: [],
        resolve: (value) => {
          clearTimeout(pending.hardTimer);
          if (pending.idleTimer) clearTimeout(pending.idleTimer);
          this.pending = null;
          resolve(value);
        },
        reject: (err) => {
          clearTimeout(pending.hardTimer);
          if (pending.idleTimer) clearTimeout(pending.idleTimer);
          this.pending = null;
          reject(err);
        },
        hardTimer: setTimeout(() => {
          if (pending.chunks.length > 0) pending.resolve(pending.chunks.join(''));
          else pending.reject(new Error(`RCON request timed out after ${this.timeoutMs}ms`));
        }, this.timeoutMs)
      };
      (pending as Pending & { isAuth: boolean }).isAuth = isAuth;
      this.pending = pending;
      this.socket.write(RconClient.encode(id, type, body));
    });
  }

  private onData(data: Buffer): void {
    this.buffer = Buffer.concat([this.buffer, data]);
    while (this.buffer.length >= 4) {
      const length = this.buffer.readInt32LE(0);
      if (this.buffer.length < 4 + length) break;
      const packet = this.buffer.subarray(4, 4 + length);
      this.buffer = this.buffer.subarray(4 + length);
      const id = packet.readInt32LE(0);
      const body = packet.subarray(8, packet.length - 2).toString('utf8');
      this.handlePacket(id, body);
    }
  }

  private handlePacket(id: number, body: string): void {
    const pending = this.pending as (Pending & { isAuth?: boolean }) | null;
    if (!pending) return;

    if (pending.isAuth) {
      if (id === -1) pending.reject(new Error('RCON authentication failed (wrong rcon.password)'));
      else if (id === pending.id) pending.resolve('');
      return;
    }

    if (id !== pending.id) return;
    pending.chunks.push(body);
    if (pending.idleTimer) clearTimeout(pending.idleTimer);
    // Minecraft splits replies > 4096 bytes into several packets with the same id.
    pending.idleTimer = setTimeout(() => pending.resolve(pending.chunks.join('')), body.length >= 4000 ? 150 : 30);
  }

  static encode(id: number, type: number, body: string): Buffer {
    const bodyBuf = Buffer.from(body, 'utf8');
    const buf = Buffer.alloc(14 + bodyBuf.length);
    buf.writeInt32LE(10 + bodyBuf.length, 0);
    buf.writeInt32LE(id, 4);
    buf.writeInt32LE(type, 8);
    bodyBuf.copy(buf, 12);
    buf.writeInt16LE(0, 12 + bodyBuf.length);
    return buf;
  }
}
