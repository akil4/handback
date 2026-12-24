import { headers } from "next/headers";
import QRCode from "qrcode";

export async function generatePermitQrDataUrl(
  permitId: string,
): Promise<string> {
  const hdrs = await headers();
  const forwardedHost = hdrs.get("x-forwarded-host");
  const host = forwardedHost ?? hdrs.get("host") ?? "localhost:3000";
  const forwardedProto = hdrs.get("x-forwarded-proto");
  const proto =
    forwardedProto ??
    (host.startsWith("localhost") || host.startsWith("127.0.0.1")
      ? "http"
      : "https");

  const url = `${proto}://${host}/permits/${permitId}`;
  return QRCode.toDataURL(url, {
    errorCorrectionLevel: "M",
    margin: 1,
    width: 240,
    color: {
      dark: "#0f172a",
      light: "#ffffff",
    },
  });
}
