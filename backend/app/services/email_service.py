import html
import logging
import smtplib
from email.message import EmailMessage
from pathlib import Path

from app.core.config import get_settings

logger = logging.getLogger("medqr.email")
TUTORIAL_GIF_PATH = Path(__file__).resolve().parent.parent / "assets" / "tutorial-medqr.gif"


def smtp_configured() -> bool:
    s = get_settings()
    return bool(s.smtp_host and s.smtp_user and s.smtp_password)


def build_welcome_email(
    *,
    to_email: str,
    full_name: str | None,
    username: str,
    app_url: str,
    tutorial_url: str | None = None,
) -> EmailMessage:
    s = get_settings()
    sender = s.smtp_from or s.smtp_user or "no-reply@medqr.local"
    display = (full_name or username).strip()
    safe_name = html.escape(display)
    safe_user = html.escape(username)
    base = app_url.rstrip("/")
    login_url = f"{base}/login"
    reader_url = f"{base}/ler"
    extra_tutorial = (
        f'<p style="margin:12px 0 0;font-size:13px;color:#475569;">'
        f'Assista também ao tutorial: <a href="{html.escape(tutorial_url)}" style="color:#0F766E;font-weight:600;">abrir guia em vídeo/animação</a>.'
        f"</p>"
        if tutorial_url
        else ""
    )

    msg = EmailMessage()
    msg["Subject"] = "Bem-vindo(a) ao MedQR — Seu acesso foi liberado!"
    msg["From"] = sender
    msg["To"] = to_email

    text_body = (
        f"Olá, {display}!\n\n"
        "Seu cadastro no MedQR foi aprovado e seu acesso já está liberado.\n\n"
        f"Usuário: {username}\n"
        f"Acesse o painel: {login_url}\n"
        f"Leitor offline (sem login): {reader_url}\n\n"
        "Como usar em 4 passos:\n"
        "1. Faça login e cadastre os dados médicos (tipo sanguíneo, alergias, medicamentos e contatos).\n"
        "2. Personalize seu QR Code (cores, degradê, formato e logo MedQR).\n"
        "3. Emita sua carteira CR80 em PDF/PNG ou papel de parede 9:16.\n"
        "4. Na emergência, qualquer celular lê o QR Code mesmo sem internet.\n\n"
        "Equipe MedQR\n"
    )
    msg.set_content(text_body)

    has_gif = TUTORIAL_GIF_PATH.is_file()
    gif_block = (
        '<div style="margin:20px 0;text-align:center;">'
        '<img src="cid:tutorial-medqr" alt="Tutorial rápido MedQR em português" '
        'style="max-width:100%;height:auto;border-radius:16px;border:1px solid #E2E8F0;" />'
        "</div>"
        if has_gif
        else ""
    )

    html_body = f"""<!DOCTYPE html>
<html lang="pt-BR">
<body style="margin:0;padding:24px;background:#F5F7FA;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#14213D;">
  <div style="max-width:600px;margin:0 auto;background:#FFFFFF;border-radius:24px;overflow:hidden;border:1px solid #E2E8F0;">
    <div style="background:#14213D;padding:22px 28px;color:#FFFFFF;">
      <div style="font-size:22px;font-weight:800;letter-spacing:-0.02em;">MedQR</div>
      <div style="font-size:12px;color:#CBD5E1;margin-top:2px;">Identificação Médica · QR Code 100% Offline</div>
    </div>
    <div style="padding:28px;">
      <p style="margin:0 0 12px;font-size:18px;font-weight:700;">Olá, {safe_name}!</p>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#475569;">
        Seu cadastro foi <strong>aprovado</strong> e o seu acesso ao <strong>MedQR</strong> já está liberado.
      </p>
      <div style="background:#F0FDFA;border:1px solid #99F6E4;border-radius:14px;padding:14px 16px;margin:0 0 18px;font-size:14px;">
        <strong>Seu usuário:</strong> <code>{safe_user}</code>
      </div>
      <div style="text-align:center;margin:22px 0;">
        <a href="{html.escape(login_url)}" style="display:inline-block;background:#0F766E;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:12px 26px;border-radius:999px;">
          Acessar o MedQR
        </a>
      </div>
      <h3 style="margin:22px 0 8px;font-size:15px;color:#14213D;">Guia rápido de uso (em português)</h3>
      {gif_block}
      <ol style="margin:12px 0 0;padding-left:18px;font-size:13px;line-height:1.7;color:#475569;">
        <li>Cadastre os dados médicos essenciais (CPF, endereço e foto nunca entram no QR Code).</li>
        <li>Personalize seu QR Code com cores, degradê, formato e logo MedQR.</li>
        <li>Emita sua carteira CR80 (PDF/PNG), tela de bloqueio 9:16 ou adesivo.</li>
        <li>Em emergências, médicos e socorristas leem tudo em <a href="{html.escape(reader_url)}" style="color:#0F766E;">/ler</a> mesmo sem internet.</li>
      </ol>
      {extra_tutorial}
    </div>
    <div style="background:#F8FAFC;border-top:1px solid #E2E8F0;padding:16px 28px;font-size:12px;color:#64748B;text-align:center;">
      MedQR · Privacidade LGPD desde a concepção · Este é um e-mail automático.
    </div>
  </div>
</body>
</html>"""

    msg.add_alternative(html_body, subtype="html")
    if has_gif:
        html_part = msg.get_payload()[1]
        html_part.add_related(
            TUTORIAL_GIF_PATH.read_bytes(),
            maintype="image",
            subtype="gif",
            cid="<tutorial-medqr>",
            filename="tutorial-medqr.gif",
        )
    return msg


def send_welcome_email(*, to_email: str, full_name: str | None, username: str) -> bool:
    """Envia e-mail de boas-vindas via SMTP configurado no .env. Retorna True se enviado."""
    if not to_email or not smtp_configured():
        logger.info("SMTP não configurado ou usuário sem e-mail; envio de boas-vindas ignorado.")
        return False

    s = get_settings()
    host = (s.smtp_host or "").strip()
    user = (s.smtp_user or "").strip()
    password = (s.smtp_password or "").strip()
    if "gmail.com" in host.lower():
        password = password.replace(" ", "")

    msg = build_welcome_email(
        to_email=to_email,
        full_name=full_name,
        username=username,
        app_url=s.app_base_url,
        tutorial_url=s.welcome_tutorial_url,
    )
    try:
        if s.smtp_use_ssl:
            with smtplib.SMTP_SSL(host, s.smtp_port, timeout=15) as server:
                server.ehlo()
                server.login(user, password)
                server.send_message(msg)
        else:
            with smtplib.SMTP(host, s.smtp_port, timeout=15) as server:
                server.ehlo()
                if s.smtp_use_tls:
                    server.starttls()
                    server.ehlo()
                server.login(user, password)
                server.send_message(msg)
        return True
    except Exception:
        logger.exception("Falha ao enviar e-mail de boas-vindas via SMTP (host=%s port=%s).", host, s.smtp_port)
        return False
