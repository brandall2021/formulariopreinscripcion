import pytest

from app.notificaciones.html_seguro import (
    html_desde_texto,
    renderizar_html,
    sanear_html,
    texto_de_html,
)


def test_sanear_html_elimina_codigo_y_atributos_no_permitidos():
    resultado = sanear_html(
        '<p style="color:red">Hola<script>alert(1)</script>'
        '<img src="https://example.com/x" onerror="alert(2)">'
        '<a href="https://face.unt.edu.ar" onclick="alert(3)">Portal</a></p>'
    )
    assert "alert" not in resultado
    assert "<script" not in resultado
    assert "<img" not in resultado
    assert "style=" not in resultado
    assert "onclick=" not in resultado
    assert 'href="https://face.unt.edu.ar"' in resultado
    assert 'rel="noopener noreferrer"' in resultado


@pytest.mark.parametrize(
    "href",
    [
        "javascript:alert(1)",
        "data:text/html,hello",
        "{{url_portal}}",
        "https://{{host}}/portal",
        "//face.unt.edu.ar",
        "/portal",
        "https://",
        "https://face.unt.edu.ar{{suffix}}",
    ],
)
def test_sanear_html_rechaza_enlaces_inseguros(href):
    with pytest.raises(ValueError, match="enlace"):
        sanear_html(f'<a href="{href}">Portal</a>')


def test_sanear_html_permite_solo_esquemas_http_https():
    assert 'href="http://face.unt.edu.ar"' in sanear_html(
        '<a href="http://face.unt.edu.ar">Portal</a>'
    )


def test_sanear_html_rechaza_href_peligroso_en_etiquetas_autocerradas_y_entidades():
    with pytest.raises(ValueError, match="enlace"):
        sanear_html('<a href="javascript:alert(1)"/>')
    with pytest.raises(ValueError, match="enlace"):
        sanear_html('<a href="java&#115;cript:alert(1)">Portal</a>')
    with pytest.raises(ValueError, match="enlace"):
        sanear_html('<a href="https://[ipv6-rota">Portal</a>')


def test_renderizar_html_escapa_variables_solo_en_texto():
    resultado = renderizar_html(
        '<p>Hola {{alumno_nombre}}. <a href="https://face.unt.edu.ar">Portal</a></p>',
        {"alumno_nombre": "<img src=x>"},
    )
    assert "&lt;img src=x&gt;" in resultado
    assert "<img" not in resultado
    assert 'href="https://face.unt.edu.ar"' in resultado
    assert 'rel="noopener noreferrer"' in resultado


def test_renderizar_html_rechaza_variable_ausente_en_contexto():
    with pytest.raises(ValueError, match="alumno_nombre"):
        renderizar_html("<p>Hola {{alumno_nombre}}</p>", {})


def test_renderizar_html_no_sustituye_placeholders_en_atributos():
    with pytest.raises(ValueError, match="enlace"):
        renderizar_html('<a href="https://face.unt.edu.ar/{{slug}}">Portal</a>', {"slug": "x"})


def test_renderizar_html_observaciones_con_saltos_no_se_interpretan_como_html():
    resultado = renderizar_html(
        "<p>{{observaciones}}</p>",
        {"observaciones": "Primera línea\n<img src=x>\nÚltima línea"},
    )
    assert "Primera línea<br>&lt;img src=x&gt;<br>Última línea" in resultado
    assert "<img" not in resultado


def test_texto_de_html_conserva_listas_y_enlaces_legibles():
    resultado = texto_de_html(
        '<p>Requisitos:</p><ol><li>DNI</li><li>Foto</li></ol>'
        '<ul><li>Comprobante</li></ul><p><a href="https://face.unt.edu.ar">Portal</a></p>'
    )
    assert "1. DNI" in resultado
    assert "2. Foto" in resultado
    assert "• Comprobante" in resultado
    assert "Portal (https://face.unt.edu.ar)" in resultado
    assert "<" not in resultado


def test_texto_de_html_no_imprime_etiquetas_y_decodifica_entidades():
    assert texto_de_html("<p>Hola &amp; gracias<br>Hasta luego</p>") == (
        "Hola & gracias\nHasta luego"
    )


def test_html_desde_texto_convierte_parrafos_y_saltos_escapados():
    assert html_desde_texto("A < B\nB\n\nC & D") == (
        "<p>A &lt; B<br>B</p><p>C &amp; D</p>"
    )
