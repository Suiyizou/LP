package com.cargoplanner.backend.assistant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.cargoplanner.backend.auth.AuthenticatedUser;
import com.cargoplanner.backend.authorization.MenuPermissions;
import com.cargoplanner.backend.common.ApiException;
import com.cargoplanner.backend.customer.CustomerAccessGuard;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.awt.Color;
import java.awt.Font;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.mock.web.MockMultipartFile;

class TrackingImageControllerTest {
  private final AuthenticatedUser staff = new AuthenticatedUser(7, "staff", "Staff", "BUSINESS", "ACTIVE");
  private final MenuPermissions menus = mock(MenuPermissions.class);
  private TrackingImageController controller(String executable, String... permissions) {
    when(menus.current(staff)).thenReturn(new MenuPermissions.Access("test", List.of(permissions), 0));
    return new TrackingImageController(new CustomerAccessGuard(), menus, new ObjectMapper(), executable);
  }

  private MockMultipartFile sample() throws Exception {
    BufferedImage image = new BufferedImage(770, 230, BufferedImage.TYPE_INT_RGB);
    var g = image.createGraphics();
    g.setColor(Color.WHITE);
    g.fillRect(0, 0, image.getWidth(), image.getHeight());
    g.setFont(new Font("Consolas", Font.PLAIN, 38));
    g.setColor(Color.BLACK);
    g.drawString("Carrier", 30, 55);
    g.drawString("Reference", 300, 55);
    g.drawString("MSC", 30, 124);
    g.drawString("LPDEMO000001", 300, 124);
    g.drawString("MAERSK", 30, 193);
    g.drawString("LPDEMO000002", 300, 193);
    g.dispose();
    var bytes = new ByteArrayOutputStream();
    ImageIO.write(image, "PNG", bytes);
    return new MockMultipartFile("file", "sample.png", "image/png", bytes.toByteArray());
  }

  @Test void permissionAndImageChecksPrecedeRecognition() throws Exception {
    var file = sample();
    assertThatThrownBy(() -> controller("", "tracking").read(file, staff)).isInstanceOf(ApiException.class);
    assertThatThrownBy(() -> controller("", "tracking", "business").read(file,
        new AuthenticatedUser(8, "test", "Test", "CUSTOMER", "ACTIVE"))).isInstanceOf(ApiException.class);
    var api = controller("", "tracking", "business");
    assertThatThrownBy(() -> api.read(
        new MockMultipartFile("file", "bad.jpg", "image/jpeg", file.getBytes()), staff))
        .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.status().value()).isEqualTo(400));
    assertThatThrownBy(() -> api.read(file, staff)).isInstanceOfSatisfying(
        ApiException.class, e -> assertThat(e.code()).isEqualTo("OCR_UNAVAILABLE"));
  }

  @Test @EnabledIfEnvironmentVariable(named = "LP_ASSISTANT_OCR_PYTHON", matches = ".+")
  void realLocalOcrDoesNotStartTrackingOrGuessAnAccount() throws Exception {
    var file = sample();
    Files.createDirectories(Path.of("target"));
    Files.write(Path.of("target", "copilot-tracking-sample.png"), file.getBytes());
    var result = controller(System.getenv("LP_ASSISTANT_OCR_PYTHON"), "business", "tracking")
        .read(file, staff).getBody();
    assertThat(result).containsEntry("requiresReview", true).containsEntry("source", "LOCAL_RAPIDOCR");
    // On some installed OCR weights the first O is transcribed as a zero. Preserve the literal
    // output, never repair identifiers in the OCR process or submit without review.
    assertThat(result.get("text").toString())
        .matches("Carrier\\tReference\\nMSC\\tLPDEM[O0]000001\\nMAERSK\\tLPDEM[O0]000002");
  }
}
