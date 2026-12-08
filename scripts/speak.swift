// Speaks a line in a voice the speech framework offers (Siri's included) into
// an audio file: swift speak.swift <voice identifier> <out.caf> <text>
import AVFoundation

let args = CommandLine.arguments
guard args.count == 4 else {
  FileHandle.standardError.write("usage: speak.swift <voice id> <out.caf> <text>\n".data(using: .utf8)!)
  exit(2)
}
let (voiceId, outPath, text) = (args[1], args[2], args[3])
// Siri's voices are found in the list before they answer to their name.
let listed = AVSpeechSynthesisVoice.speechVoices().first { $0.identifier == voiceId }
guard let voice = listed ?? AVSpeechSynthesisVoice(identifier: voiceId) else {
  FileHandle.standardError.write("No voice \(voiceId)\n".data(using: .utf8)!)
  exit(1)
}

let synth = AVSpeechSynthesizer()
let utterance = AVSpeechUtterance(string: text)
utterance.voice = voice
var file: AVAudioFile?
var done = false
var frames = 0

synth.write(utterance) { buffer in
  guard let pcm = buffer as? AVAudioPCMBuffer else { return }
  if pcm.frameLength == 0 { done = true; return }
  do {
    if file == nil {
      file = try AVAudioFile(
        forWriting: URL(fileURLWithPath: outPath),
        settings: pcm.format.settings,
        commonFormat: pcm.format.commonFormat,
        interleaved: pcm.format.isInterleaved)
    }
    try file?.write(from: pcm)
    frames += Int(pcm.frameLength)
  } catch {
    FileHandle.standardError.write("Write failed: \(error)\n".data(using: .utf8)!)
    done = true
  }
}

// The framework hands over audio on the main thread: keep it turning.
let deadline = Date().addingTimeInterval(60)
while !done && Date() < deadline {
  RunLoop.main.run(until: Date().addingTimeInterval(0.05))
}
file = nil
if frames == 0 { FileHandle.standardError.write("No audio came.\n".data(using: .utf8)!); exit(1) }
