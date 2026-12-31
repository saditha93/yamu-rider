import java.util.HexFormat;
import java.util.jar.JarFile;
import java.security.MessageDigest;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

class VerifyBundle {
  public static void main(String[] args) throws Exception {
    boolean bundle=false, manifest=false;
    try (var jar=new JarFile(args[0],true)) {
      for (var e:java.util.Collections.list(jar.entries())) {
        String name=e.getName();
        if (e.isDirectory() || name.matches("(?i)META-INF/(MANIFEST.MF|[^/]+[.](SF|RSA|DSA|EC))")) continue;
        try (var in=jar.getInputStream(e)) {
          if(name.equals("base/assets/index.android.bundle")){
            var code=new String(in.readAllBytes(),StandardCharsets.ISO_8859_1);
            bundle=code.contains("https://api-staging.yamu.taxi") && code.contains("onbmbkmoukooltyaiarv.supabase.co")
              && !code.contains("https://api.yamu.taxi");
          }else if(name.equals("base/manifest/AndroidManifest.xml")){
            var xml=new String(in.readAllBytes(),StandardCharsets.ISO_8859_1);
            manifest=xml.contains(args[2]);
          }else in.transferTo(OutputStream.nullOutputStream());
        }
        var signers=e.getCodeSigners();
        if(signers==null || signers.length!=1)throw new SecurityException("Expected a single signer on each entry");
        var cert=(java.security.cert.X509Certificate)signers[0].getSignerCertPath().getCertificates().get(0);
        cert.checkValidity();
        var fingerprint=HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(cert.getEncoded()));
        if (!fingerprint.equals(args[1])) throw new SecurityException("Unexpected bundle signer");
      }
    }
    if(!bundle||!manifest)throw new SecurityException("Unexpected Android package or service configuration");
    System.out.println("Verified staging bundle for "+args[2]);
  }
}
