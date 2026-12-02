class PcmCaptureProcessor extends AudioWorkletProcessor {
    constructor(options) {
        super();
        this.targetSampleRate = options?.processorOptions?.targetSampleRate ?? 16000;
        this.chunkSamples = Math.round(this.targetSampleRate * 0.1); // 100 ms chunks
        this.buffer = new Int16Array(this.chunkSamples);
        this.offset = 0;
        this.ratio = sampleRate / this.targetSampleRate;
        this.sourcePosition = 0;
        this.lastSample = 0;
    }

    process(inputs) {
        const channel = inputs[0]?.[0];
        if (!channel || channel.length === 0) return true;

        let pos = this.sourcePosition;
        while (pos < channel.length) {
            const index = Math.floor(pos);
            const frac = pos - index;
            const current = channel[index];
            const prev = index > 0 ? channel[index - 1] : this.lastSample;
            const sample = prev + (current - prev) * frac;

            const clamped = Math.max(-1, Math.min(1, sample));
            this.buffer[this.offset++] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);

            if (this.offset >= this.chunkSamples) {
                const payload = this.buffer.slice(0, this.offset);
                this.port.postMessage(payload.buffer, [payload.buffer]);
                this.offset = 0;
            }
            pos += this.ratio;
        }

        this.lastSample = channel[channel.length - 1];
        this.sourcePosition = pos - channel.length;
        return true;
    }
}

registerProcessor("pcm-capture-processor", PcmCaptureProcessor);
