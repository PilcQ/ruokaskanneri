package fi.ruokaskanneri.ocr

import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

// Strict on-device transcription with Google ML Kit (Latin script).
// Each line carries ML Kit's own confidence (0..1), which the app's quality check uses.
class RuokaOcrModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("RuokaOcr")

    Constants("isSupported" to true)

    AsyncFunction("recognizeAsync") { uriString: String, promise: Promise ->
      try {
        val context = appContext.reactContext ?: throw Exception("No React context")
        val uri = when {
          uriString.startsWith("content://") || uriString.startsWith("file://") -> Uri.parse(uriString)
          else -> Uri.fromFile(File(uriString))
        }
        val image = InputImage.fromFilePath(context, uri)
        val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
        recognizer.process(image)
          .addOnSuccessListener { result ->
            val lines = ArrayList<Map<String, Any>>()
            for (block in result.textBlocks) {
              for (line in block.lines) {
                lines.add(mapOf("text" to line.text, "confidence" to line.confidence.toDouble()))
              }
            }
            recognizer.close()
            promise.resolve(mapOf("lines" to lines))
          }
          .addOnFailureListener { error ->
            recognizer.close()
            promise.reject(CodedException("ERR_OCR", error.message ?: "OCR failed", error))
          }
      } catch (error: Exception) {
        promise.reject(CodedException("ERR_OCR", error.message ?: "OCR failed", error))
      }
    }
  }
}
