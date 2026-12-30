package com.cargoplanner.backend.assistant;

import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.auth.UserAuthInterceptor;
import com.cargoplanner.backend.authorization.MenuPermissions;
import com.cargoplanner.backend.common.ApiException;
import com.cargoplanner.backend.customer.CustomerAccessGuard;
import com.cargoplanner.backend.text.image.ImageCargoRecognition;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestAttribute;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** Local, opt-in transcription. No filename, shell, externally supplied command, or carrier request. */
@RestController
public class TrackingImageController {
  private final CustomerAccessGuard guard;
  private final MenuPermissions menus;
  private final ObjectMapper mapper;
  private final String python;
  private final Semaphore slots = new Semaphore(1);

  public TrackingImageController(CustomerAccessGuard guard, MenuPermissions menus, ObjectMapper mapper,
      @Value("${lp.assistant.ocr.python:}") String python) {
    this.guard = guard;
    this.menus = menus;
    this.mapper = mapper;
    this.python = python;
  }

  @PostMapping("/api/business/shipments/assistant/tracking/image")
  public ResponseEntity<Map<String, Object>> read(@RequestParam("file") MultipartFile file,
      @RequestAttribute(UserAuthInterceptor.CURRENT_USER_ATTRIBUTE) AuthenticatedUser actor) {
    guard.requireManager(actor);
    var permissions = menus.current(actor);
    MenuPermissions.require(permissions, "business");
    MenuPermissions.require(permissions, "tracking");
    if (!slots.tryAcquire()) {
      throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "OCR_BUSY", "Local OCR is busy");
    }
    try {
      new ImageCargoRecognition(mapper).read(file);
      if (python.isBlank() || !Path.of(python).isAbsolute() || !Files.isExecutable(Path.of(python))) {
        throw unavailable();
      }
      var result = mapper.readTree(transcribe(file.getBytes()));
      String text = result.path("text").asText("");
      if (text.isBlank() || text.length() > 24_000 || text.lines().count() > 500) {
        throw new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, "OCR_UNREADABLE",
            "Crop the list to 500 clear rows or paste the original text");
      }
      return ResponseEntity.ok().cacheControl(CacheControl.noStore())
          .body(Map.of("text", text, "source", "LOCAL_RAPIDOCR", "requiresReview", true));
    } catch (ApiException error) {
      throw error;
    } catch (InterruptedException error) {
      Thread.currentThread().interrupt();
      throw unavailable();
    } catch (Exception error) {
      throw unavailable();
    } finally {
      slots.release();
    }
  }

  private byte[] transcribe(byte[] input) throws Exception {
    String script = new ClassPathResource("assistant/tracking_ocr.py")
        .getContentAsString(java.nio.charset.StandardCharsets.UTF_8);
    var command = new ProcessBuilder(python, "-P", "-E", "-c", script);
    var allowed = Set.of("SYSTEMROOT", "WINDIR", "PATH", "TEMP", "TMP", "HOME", "USERPROFILE",
        "APPDATA", "LOCALAPPDATA", "PROGRAMFILES", "PROGRAMFILES(X86)", "SYSTEMDRIVE");
    command.environment().keySet().removeIf(k -> !allowed.contains(k.toUpperCase(java.util.Locale.ROOT)));
    Process process = command.redirectError(ProcessBuilder.Redirect.DISCARD).start();
    try {
      var output = CompletableFuture.supplyAsync(() -> {
        try (var source = process.getInputStream(); var sink = process.getOutputStream()) {
          sink.write(input);
          sink.close(); // Signal EOF to Python before reading its result.
          return source.readNBytes(128 * 1024);
        } catch (IOException error) {
          throw new UncheckedIOException(error);
        }
      });
      if (!process.waitFor(45, TimeUnit.SECONDS) || process.exitValue() != 0) throw unavailable();
      return output.get(2, TimeUnit.SECONDS);
    } finally {
      if (process.isAlive()) process.destroyForcibly();
    }
  }

  private static ApiException unavailable() {
    return new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "OCR_UNAVAILABLE",
        "Local OCR is not available. Paste text or upload Excel instead.");
  }
}
