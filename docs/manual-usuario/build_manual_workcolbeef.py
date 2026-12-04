"""Genera Manual-de-Usuario-WorkColbeef.docx (estilo similar a JURICOM)."""

from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor

BASE = Path(__file__).parent
IMG = BASE / "img"
OUT = BASE / "Manual-de-Usuario-WorkColbeef.docx"

GREEN = RGBColor(0x16, 0x39, 0x66)  # mismo azul corporativo que JURICOM
ACCENT = RGBColor(0x1B, 0x5E, 0x3B)
MUTED = RGBColor(0x6B, 0x72, 0x80)


def shade(paragraph, color_hex: str) -> None:
    pPr = paragraph._p.get_or_add_pPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:fill"), color_hex)
    pPr.append(shd)


def set_run(run, *, size=11, bold=False, color=None, name="Calibri"):
    run.font.name = name
    run._element.rPr.rFonts.set(qn("w:eastAsia"), name)
    run.font.size = Pt(size)
    run.bold = bold
    if color is not None:
        run.font.color.rgb = color


def add_title(doc, text, level=1):
    p = doc.add_heading(text, level=level)
    for run in p.runs:
        set_run(run, size=16 if level == 1 else 13, bold=True, color=GREEN)
    return p


def add_p(doc, text, *, bold=False, italic=False, size=11, color=None, center=False):
    p = doc.add_paragraph()
    if center:
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = p.add_run(text)
    set_run(run, size=size, bold=bold, color=color)
    run.italic = italic
    p.paragraph_format.space_after = Pt(8)
    return p


def add_bullets(doc, items):
    for item in items:
        p = doc.add_paragraph(style="List Bullet")
        run = p.add_run(item)
        set_run(run, size=11)


def add_image(doc, name, caption, width=5.8):
    path = IMG / name
    if path.exists():
        doc.add_picture(str(path), width=Inches(width))
        doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
    else:
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        run = p.add_run(f"[ Imagen pendiente: {name} ]")
        set_run(run, size=10, color=MUTED)
        run.italic = True
        shade(p, "EEF2F7")
    cap = doc.add_paragraph()
    cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = cap.add_run(caption)
    set_run(run, size=9, color=MUTED)
    run.italic = True
    cap.paragraph_format.space_after = Pt(14)


def add_tip(doc, text):
    p = doc.add_paragraph()
    run = p.add_run("Nota: ")
    set_run(run, size=10, bold=True, color=ACCENT)
    run2 = p.add_run(text)
    set_run(run2, size=10)
    shade(p, "F0F7F3")
    p.paragraph_format.space_before = Pt(6)
    p.paragraph_format.space_after = Pt(12)


def add_table(doc, headers, rows):
    table = doc.add_table(rows=1, cols=len(headers))
    table.style = "Light Grid Accent 1"
    for i, h in enumerate(headers):
        cell = table.rows[0].cells[i]
        cell.paragraphs[0].text = ""
        run = cell.paragraphs[0].add_run(h)
        set_run(run, size=10, bold=True, color=GREEN)
    for row in rows:
        cells = table.add_row().cells
        for i, val in enumerate(row):
            cells[i].paragraphs[0].text = ""
            run = cells[i].paragraphs[0].add_run(val)
            set_run(run, size=10)
    doc.add_paragraph()


def build():
    doc = Document()
    section = doc.sections[0]
    section.top_margin = Inches(0.7)
    section.bottom_margin = Inches(0.7)
    section.left_margin = Inches(0.85)
    section.right_margin = Inches(0.85)

    # Portada
    if (IMG / "logo-colbeef.png").exists():
        try:
            doc.add_picture(str(IMG / "logo-colbeef.png"), width=Inches(1.4))
            doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
        except Exception:
            pass

    add_p(doc, "Manual de Usuario", bold=True, size=26, color=GREEN, center=True)
    add_p(doc, "WorkColbeef · Portal central Colbeef", bold=True, size=16, color=ACCENT, center=True)
    add_p(
        doc,
        "Guía paso a paso: ingreso, cambio de contraseña y uso del panel",
        size=11,
        color=MUTED,
        center=True,
    )
    add_p(doc, "Desarrollo y Tecnología · Colbeef", size=10, color=MUTED, center=True)
    add_p(doc, "Versión 1.0 — diciembre 2026", size=10, color=MUTED, center=True)
    doc.add_page_break()

    add_title(doc, "Cómo usar este manual", 1)
    add_p(
        doc,
        "Este documento está pensado para todos los colaboradores que ingresan a "
        "WorkColbeef. Sigue los pasos en orden la primera vez. Luego úsalo como "
        "referencia rápida cuando necesites abrir una aplicación o reportar un problema.",
    )
    add_bullets(
        doc,
        [
            "Sección 1: qué es WorkColbeef",
            "Sección 2: cómo ingresar",
            "Sección 3: cambio de contraseña (obligatorio en el primer acceso)",
            "Sección 4: panel de módulos y apertura de aplicaciones",
            "Sección 5: problemas frecuentes y soporte",
        ],
    )

    add_title(doc, "1. ¿Qué es WorkColbeef?", 1)
    add_p(
        doc,
        "WorkColbeef es el portal central de Colbeef. Con un solo usuario y contraseña "
        "accedes a los módulos autorizados para tu cargo. Las aplicaciones conectadas "
        "al portal abren con tu sesión (sin pedir otra clave), cuando ya están "
        "integradas.",
    )
    add_p(doc, "Dirección del portal (producción):", bold=True)
    add_p(doc, "http://192.168.20.205:8000", size=12, color=GREEN)
    add_tip(
        doc,
        "Usa Chrome o Microsoft Edge. Si no ves un módulo, es porque aún no tienes "
        "permiso: solicítalo a tu jefe y a Desarrollo y Tecnología.",
    )

    add_title(doc, "2. Cómo ingresar", 1)
    add_bullets(
        doc,
        [
            "Abre el portal en el navegador.",
            "En Usuario o correo escribe tu correo corporativo "
            "(ejemplo: nombre.apellido@colbeef.com).",
            "En Contraseña escribe la clave temporal que te entregó Tecnología "
            "(o tu clave actual si ya la cambiaste).",
            "Pulsa Ingresar.",
        ],
    )
    add_image(
        doc,
        "02-iniciar-sesion.png",
        "Figura 1. Pantalla Iniciar sesión de WorkColbeef.",
    )

    add_title(doc, "3. Primer ingreso — cambio de contraseña", 1)
    add_p(
        doc,
        "Por seguridad, la primera vez (o después de un restablecimiento) el sistema "
        "te obliga a cambiar la contraseña temporal antes de usar cualquier módulo.",
    )
    add_bullets(
        doc,
        [
            "Ingresa con tu usuario y la contraseña temporal.",
            "Aparece el formulario de cambio de contraseña.",
            "Contraseña temporal: la misma con la que acabas de entrar.",
            "Nueva contraseña: mínimo 8 caracteres; elígela tú y no la compartas.",
            "Confirmar nueva contraseña: escríbela otra vez exactamente igual.",
            "Pulsa Cambiar contraseña.",
        ],
    )
    add_image(
        doc,
        "03-cambio-contrasena.png",
        "Figura 2. Formulario obligatorio de cambio de contraseña.",
    )
    add_tip(
        doc,
        "Hasta que completes el cambio no verás aplicaciones ni podrás abrirlas. "
        "Guarda tu nueva clave en un lugar seguro.",
    )

    add_title(doc, "4. Panel de módulos", 1)
    add_p(
        doc,
        "Después del ingreso verás el panel principal. Solo aparecen los módulos y "
        "programas autorizados para tu cuenta.",
    )
    add_image(
        doc,
        "04-panel-inicio.png",
        "Figura 3. Inicio del panel WorkColbeef.",
    )
    add_image(
        doc,
        "05-modulos-grilla.png",
        "Figura 4. Módulos y accesos disponibles (ejemplo).",
    )
    add_bullets(
        doc,
        [
            "Haz clic en el módulo o en el programa concreto que necesitas "
            "(por ejemplo Juricom, Contabilidad, Inventarios, Planner Controller).",
            "Si la aplicación está integrada, entra con tu sesión de WorkColbeef.",
            "Algunas herramientas pueden abrir su propio acceso o un enlace; eso es normal.",
            "Al terminar, usa Cerrar sesión, sobre todo en equipos compartidos.",
        ],
    )

    add_title(doc, "5. Problemas frecuentes y soporte", 1)
    add_table(
        doc,
        ["Situación", "Qué hacer"],
        [
            [
                "No me deja entrar",
                "Revisa correo y clave. Si la olvidaste, pide restablecimiento a Tecnología.",
            ],
            [
                "Pide cambiar contraseña otra vez",
                "Te restablecieron la cuenta: define una clave nueva.",
            ],
            [
                "No veo un módulo",
                "No tienes permiso. Solicítalo a tu jefe y a Tecnología.",
            ],
            [
                "La app pide login otra vez",
                "Esa app aún no usa SSO o tu cuenta local no está lista. Reporta el caso.",
            ],
            [
                "Error al abrir una app",
                "Anota hora y mensaje. Usa Reportar error o bug en el portal.",
            ],
        ],
    )
    add_p(doc, "Soporte", bold=True, size=12, color=GREEN)
    add_bullets(
        doc,
        [
            "Correo: desarrollo.tecnologia@colbeef.com",
            "Desde el portal: Reportar error o bug (queda un ID de caso).",
        ],
    )
    add_p(
        doc,
        "— Equipo de Desarrollo y Tecnología · Colbeef",
        italic=True,
        size=10,
        color=MUTED,
        center=True,
    )

    doc.save(OUT)
    print(f"OK {OUT}")


if __name__ == "__main__":
    build()
