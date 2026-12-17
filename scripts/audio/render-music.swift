import Foundation
import AVFoundation
import AudioToolbox

struct TrackSpec: Codable {
    let channel: Int
    let program: Int
    let percussion: Bool?
    let volume: Float?
    let pan: Float?
    let reverb: Float?
}

struct EventSpec: Codable {
    let time: Double
    let duration: Double
    let channel: Int
    let note: Int
    let velocity: Int
    let bend: Double?
}

struct ScoreSpec: Codable {
    let duration: Double
    let sampleRate: Double?
    let reverbWet: Float?
    let tracks: [TrackSpec]
    let events: [EventSpec]
}

struct ScheduledAction {
    let frame: Int64
    let order: Int // 0=noteOff, 1=bendReset, 2=bendSet, 3=noteOn
    let channel: Int
    let a: UInt8
    let b: UInt8
    let bendVal: UInt16
}

func renderScore() throws {
    guard CommandLine.arguments.count == 3 else {
        fputs("Usage: swift render-music.swift <score.json> <out.wav>\n", stderr)
        exit(1)
    }

    let scoreURL = URL(fileURLWithPath: CommandLine.arguments[1])
    let outURL = URL(fileURLWithPath: CommandLine.arguments[2])
    try? FileManager.default.removeItem(at: outURL)

    let scoreData = try Data(contentsOf: scoreURL)
    let score = try JSONDecoder().decode(ScoreSpec.self, from: scoreData)

    let sr = score.sampleRate ?? 48000.0
    let dlsURL = URL(fileURLWithPath: "/System/Library/Components/CoreAudio.component/Contents/Resources/gs_instruments.dls")

    let engine = AVAudioEngine()
    let reverb = AVAudioUnitReverb()
    reverb.loadFactoryPreset(.largeHall2)
    reverb.wetDryMix = max(0.0, min(100.0, score.reverbWet ?? 24.0))
    engine.attach(reverb)

    let format = AVAudioFormat(standardFormatWithSampleRate: sr, channels: 2)!
    engine.connect(reverb, to: engine.mainMixerNode, format: format)

    var samplers: [Int: AVAudioUnitSampler] = [:]
    var trackReverbs: [AVAudioUnitReverb] = []

    for tr in score.tracks {
        let sampler = AVAudioUnitSampler()
        engine.attach(sampler)

        if let trRev = tr.reverb {
            if trRev <= 0.0 {
                engine.connect(sampler, to: engine.mainMixerNode, format: format)
            } else {
                let wetMix = trRev <= 1.0 ? trRev * 100.0 : trRev
                let node = AVAudioUnitReverb()
                node.loadFactoryPreset(.largeHall2)
                node.wetDryMix = max(0.0, min(100.0, wetMix))
                engine.attach(node)
                engine.connect(sampler, to: node, format: format)
                engine.connect(node, to: engine.mainMixerNode, format: format)
                trackReverbs.append(node)
            }
        } else {
            engine.connect(sampler, to: reverb, format: format)
        }

        let isPerc = tr.percussion ?? false
        let bankMSB: UInt8 = isPerc
            ? UInt8(kAUSampler_DefaultPercussionBankMSB)
            : UInt8(kAUSampler_DefaultMelodicBankMSB)
        try sampler.loadSoundBankInstrument(
            at: dlsURL,
            program: UInt8(max(0, min(127, tr.program))),
            bankMSB: bankMSB,
            bankLSB: UInt8(kAUSampler_DefaultBankLSB)
        )

        let vol = tr.volume ?? 1.0
        sampler.overallGain = vol <= 0.0 ? -90.0 : max(-90.0, min(12.0, 20.0 * log10(vol)))
        // AVAudioUnitSampler.stereoPan expects [-100, +100], whereas TrackSpec.pan is normalized [-1, +1].
        sampler.stereoPan = max(-100.0, min(100.0, (tr.pan ?? 0.0) * 100.0))
        samplers[tr.channel] = sampler
    }
    _ = trackReverbs

    let blockFrames: AVAudioFrameCount = 128
    try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: blockFrames)
    try engine.start()

    var actions: [ScheduledAction] = []
    actions.reserveCapacity(score.events.count * 2)
    for ev in score.events {
        let startFrame = max(0, Int64((ev.time * sr).rounded()))
        let endFrame = max(startFrame + 64, Int64(((ev.time + ev.duration) * sr).rounded()))
        let note = UInt8(max(0, min(127, ev.note)))
        let vel = UInt8(max(1, min(127, ev.velocity)))
        if let bendSemi = ev.bend {
            let clamped = max(-2.0, min(2.0, bendSemi))
            let bendInt = UInt16(max(0, min(16383, Int(8192.0 + clamped * 4096.0))))
            actions.append(ScheduledAction(frame: startFrame, order: 2, channel: ev.channel, a: 0, b: 0, bendVal: bendInt))
            actions.append(ScheduledAction(frame: endFrame, order: 1, channel: ev.channel, a: 0, b: 0, bendVal: 8192))
        }
        actions.append(ScheduledAction(frame: startFrame, order: 3, channel: ev.channel, a: note, b: vel, bendVal: 8192))
        actions.append(ScheduledAction(frame: endFrame, order: 0, channel: ev.channel, a: note, b: 0, bendVal: 8192))
    }
    actions.sort { ($0.frame, $0.order) < ($1.frame, $1.order) }

    let totalFrames = max(1, Int64((score.duration * sr).rounded()))
    let outSettings: [String: Any] = [
        AVFormatIDKey: kAudioFormatLinearPCM,
        AVSampleRateKey: sr,
        AVNumberOfChannelsKey: 2,
        AVLinearPCMBitDepthKey: 32,
        AVLinearPCMIsFloatKey: true,
        AVLinearPCMIsBigEndianKey: false,
        AVLinearPCMIsNonInterleaved: false
    ]
    let renderBuf = AVAudioPCMBuffer(pcmFormat: engine.manualRenderingFormat, frameCapacity: blockFrames)!

    // Scope AVAudioFile so deinit closes and flushes the WAV data chunk size before returning.
    do {
        let outFile = try AVAudioFile(forWriting: outURL, settings: outSettings, commonFormat: .pcmFormatFloat32, interleaved: false)
        var cursor: Int64 = 0
        var actionIdx = 0

        while cursor < totalFrames {
            let nextEnd = min(totalFrames, cursor + Int64(blockFrames))
            while actionIdx < actions.count && actions[actionIdx].frame < nextEnd {
                let act = actions[actionIdx]
                if let sampler = samplers[act.channel] {
                    if act.order == 3 {
                        sampler.startNote(act.a, withVelocity: act.b, onChannel: 0)
                    } else if act.order == 0 {
                        sampler.stopNote(act.a, onChannel: 0)
                    } else {
                        sampler.sendPitchBend(act.bendVal, onChannel: 0)
                    }
                }
                actionIdx += 1
            }
            let framesToRender = AVAudioFrameCount(nextEnd - cursor)
            renderBuf.frameLength = framesToRender
            let status = try engine.renderOffline(framesToRender, to: renderBuf)
            switch status {
            case .success:
                try outFile.write(from: renderBuf)
            case .insufficientDataFromInputNode:
                break
            case .cannotDoInCurrentContext, .error:
                fputs("Manual render error (status: \(status.rawValue))\n", stderr)
                exit(2)
            @unknown default:
                fputs("Manual render unknown status: \(status.rawValue)\n", stderr)
                exit(2)
            }
            cursor = nextEnd
        }
    }

    engine.stop()
}

try renderScore()
