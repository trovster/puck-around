/**
 * The PeerJS project's free public broker, spoken to directly. It passes on one offer and one answer, which is how two browsers
 * find each other, and is hung up on as soon as they have. It only forwards messages with every field that `introduce` sends.
 */
const BROKER = 'wss://0.peerjs.com/peerjs?key=peerjs'
/** Tells a browser its own address, for networks where devices can't look each other up by name. */
const STUN = 'stun:stun.cloudflare.com:3478'
/** Milliseconds: to collect addresses, before the guest tries again, and that the connection can drop out for. */
const GATHER = 1500
const RETRY = 6000
const DROPOUT = 5000
const TRIES = 3
const BYE = 'bye'

/** offline: the broker can't be reached. silent: it can, but the other device can't. left: they were here. */
export type Gone = 'offline' | 'silent' | 'left'
interface Does {
  /** The guest can come in now. */
  ready: () => void; open: () => void; gone: (why: Gone) => void
  /** Numbers that might get lost, and messages that don't. Both come from another device, so don't trust them. */
  fast: (numbers: number[]) => void; sure: (message: unknown) => void
}

/** A name that nobody could guess, because knowing it is all that it takes to join. */
export const secret = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('')

/** A direct connection to another device. Without a `host` to call, it waits to be called. */
export class Link {
  readonly id = secret()
  private host?: string
  private on: Does
  private broker?: WebSocket
  private peer?: RTCPeerConnection
  private channels: RTCDataChannel[] = []
  private call = ''
  private token = secret()
  /** How often the broker hasn't answered. It gets more chances once it has. */
  private tries = TRIES - 1
  private beat = 0
  private retry = 0
  private state: 'meeting' | 'open' | 'over' = 'meeting'

  constructor(host: string | undefined, on: Does) { this.host = host; this.on = on; this.dial() }
  get hosting() { return !this.host }

  // Meeting

  private dial() {
    const broker = this.broker = new WebSocket(`${BROKER}&id=${this.id}&token=${this.token}`)
    broker.onmessage = e => { this.hear(e.data).catch(error => console.warn('Couldn’t connect', error)) }
    // Phones hang up when they sleep, so keep calling back.
    broker.onclose = () => { if (this.state !== 'meeting' || this.broker !== broker) return; if (++this.tries > TRIES) this.end('offline'); else setTimeout(() => { if (this.state === 'meeting') this.dial() }, 1000) }
    clearInterval(this.beat); this.beat = setInterval(() => { if (broker.readyState === WebSocket.OPEN) broker.send('{"type":"HEARTBEAT"}') }, 5000)
  }
  private async hear(data: string) {
    const { type, src, payload } = JSON.parse(data)
    if (this.state !== 'meeting') return
    if (type === 'OPEN') { this.tries = 0; if (this.host) { if (!this.call) await this.invite() } else this.on.ready() }
    else if (type === 'OFFER' && this.hosting) { const peer = this.prepare(payload.connectionId); await peer.setRemoteDescription(payload.sdp); await this.introduce(peer, 'ANSWER', src) }
    else if (type === 'ANSWER' && payload.connectionId === this.call) await this.peer?.setRemoteDescription(payload.sdp)
    else if (type === 'EXPIRE' && this.host) this.end('silent')
  }
  private async invite(tries = TRIES): Promise<void> {
    if (!tries) return this.end('silent')
    clearTimeout(this.retry); this.retry = setTimeout(() => { if (this.state === 'meeting') void this.invite(tries - 1) }, RETRY)
    await this.introduce(this.prepare(`dc_${secret()}`), 'OFFER', this.host!)
  }
  private prepare(call: string) {
    this.peer?.close(); this.call = call
    const peer = this.peer = new RTCPeerConnection({ iceServers: [{ urls: STUN }] })
    // Both sides open the same two. One drops anything late, because by then there is something newer.
    const fast = peer.createDataChannel('fast', { negotiated: true, id: 0, ordered: false, maxRetransmits: 0 }), sure = peer.createDataChannel('sure', { negotiated: true, id: 1 }), channels = this.channels = [fast, sure]
    fast.binaryType = 'arraybuffer'
    fast.onmessage = e => this.on.fast([...new Float64Array(e.data)])
    sure.onmessage = e => { if (e.data === BYE) this.end('left'); else this.on.sure(JSON.parse(e.data)) }
    for (const c of channels) {
      c.onopen = () => { if (this.peer === peer && this.state === 'meeting' && channels.every(c => c.readyState === 'open')) { this.state = 'open'; this.hangUp(); this.on.open() } }
      c.onclose = () => { if (this.peer === peer && this.state === 'open') this.end('left') }
    }
    peer.onconnectionstatechange = () => {
      if (this.peer !== peer || this.state !== 'open') return
      if (peer.connectionState === 'failed') this.end('left')
      else if (peer.connectionState === 'disconnected') setTimeout(() => { if (peer.connectionState !== 'connected') this.end('left') }, DROPOUT)
    }
    return peer
  }
  private async introduce(peer: RTCPeerConnection, type: 'OFFER' | 'ANSWER', to: string) {
    await peer.setLocalDescription()
    await new Promise<void>(done => { setTimeout(done, GATHER); const check = () => { if (peer.iceGatheringState === 'complete') done() }; peer.onicegatheringstatechange = check; check() })
    if (this.peer !== peer || this.state !== 'meeting' || this.broker?.readyState !== WebSocket.OPEN) return
    this.broker.send(JSON.stringify({ type, dst: to, payload: { type: 'data', connectionId: this.call, label: this.call, reliable: false, serialization: 'raw', sdp: peer.localDescription } }))
  }
  private hangUp() { clearInterval(this.beat); clearTimeout(this.retry); this.broker?.close(); this.broker = undefined }
  private end(why: Gone) { if (this.state === 'over') return; this.close(); this.on.gone(why) }

  // Together

  fast(numbers: number[]) { const [c] = this.channels; if (this.state === 'open' && c.readyState === 'open' && c.bufferedAmount < 1e4) c.send(new Float64Array(numbers)) }
  sure(message: unknown) { const [, c] = this.channels; if (this.state === 'open' && c.readyState === 'open') c.send(JSON.stringify(message)) }
  /** Says goodbye first, or it would take the other device a while to notice. */
  close() {
    if (this.state === 'over') return
    const [, c] = this.channels, { peer } = this
    if (this.state === 'open' && c.readyState === 'open') c.send(BYE)
    this.state = 'over'; this.hangUp(); setTimeout(() => peer?.close(), 500)
  }
}
