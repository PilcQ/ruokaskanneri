import ExpoModulesCore
import UIKit
import Vision

// Strict on-device transcription with Apple Vision.
// - language correction is OFF so Vision never "fixes" a Finnish word into a different word
// - each line carries Vision's own confidence (0...1), which the app's quality check uses
public class RuokaOcrModule: Module {
  public func definition() -> ModuleDefinition {
    Name("RuokaOcr")

    Constants([
      "isSupported": true
    ])

    AsyncFunction("recognizeAsync") { (uri: String, promise: Promise) in
      DispatchQueue.global(qos: .userInitiated).async {
        do {
          let path = uri.hasPrefix("file://") ? String(uri.dropFirst("file://".count)) : uri
          let data = try Data(contentsOf: URL(fileURLWithPath: path))
          guard let image = UIImage(data: data), let cgImage = image.cgImage else {
            promise.reject("ERR_IMAGE", "Kuvaa ei voitu avata")
            return
          }

          let request = VNRecognizeTextRequest()
          request.recognitionLevel = .accurate
          request.usesLanguageCorrection = false
          let wanted = ["fi-FI", "sv-SE", "en-US", "de-DE"]
          if let supported = try? request.supportedRecognitionLanguages() {
            let langs = wanted.filter { supported.contains($0) }
            if !langs.isEmpty {
              request.recognitionLanguages = langs
            }
          }

          let handler = VNImageRequestHandler(
            cgImage: cgImage,
            orientation: RuokaOcrModule.orientation(image.imageOrientation),
            options: [:]
          )
          try handler.perform([request])

          let observations = request.results ?? []
          // Vision returns observations roughly top-to-bottom; sort by position to be safe
          // (origin is bottom-left, so larger y = higher on the page).
          let sorted = observations.sorted { a, b in
            if abs(a.boundingBox.midY - b.boundingBox.midY) > 0.01 {
              return a.boundingBox.midY > b.boundingBox.midY
            }
            return a.boundingBox.minX < b.boundingBox.minX
          }
          var lines: [[String: Any]] = []
          for observation in sorted {
            guard let candidate = observation.topCandidates(1).first else { continue }
            lines.append([
              "text": candidate.string,
              "confidence": Double(candidate.confidence)
            ])
          }
          promise.resolve(["lines": lines])
        } catch {
          promise.reject("ERR_OCR", error.localizedDescription)
        }
      }
    }
  }

  private static func orientation(_ o: UIImage.Orientation) -> CGImagePropertyOrientation {
    switch o {
    case .up: return .up
    case .down: return .down
    case .left: return .left
    case .right: return .right
    case .upMirrored: return .upMirrored
    case .downMirrored: return .downMirrored
    case .leftMirrored: return .leftMirrored
    case .rightMirrored: return .rightMirrored
    @unknown default: return .up
    }
  }
}
