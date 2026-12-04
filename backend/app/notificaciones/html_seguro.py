"""HTML limitado para correos y su alternativa de texto plano."""

import html
import re
from html.parser import HTMLParser
from urllib.parse import urlsplit

import nh3


_ETIQUETAS = {"p", "br", "strong", "em", "ul", "ol", "li", "a"}
_VARIABLE = re.compile(r"{{\s*([a-zA-Z_][a-zA-Z_0-9]*)\s*}}")


class _ValidarEnlaces(HTMLParser):
    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag != "a":
            return
        for nombre, valor in attrs:
            if nombre != "href":
                continue
            if valor is None or "{{" in valor or "}}" in valor:
                raise ValueError("enlace inválido")
            try:
                url = urlsplit(valor)
            except ValueError as exc:
                raise ValueError("enlace inválido") from exc
            if (
                url.scheme.lower() not in {"http", "https"}
                or not url.netloc
                or any(ord(caracter) <= 32 for caracter in valor)
            ):
                raise ValueError("enlace inválido")


class _SerializarHTML(HTMLParser):
    def __init__(self, contexto: dict[str, str] | None = None):
        super().__init__(convert_charrefs=True)
        self.contexto = contexto
        self.partes: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        atributos = ""
        if tag == "a":
            href = next((valor for nombre, valor in attrs if nombre == "href"), None)
            if href is not None:
                atributos = f' href="{html.escape(href, quote=True)}"'
            atributos += ' rel="noopener noreferrer"'
        self.partes.append(f"<{tag}{atributos}>")

    def handle_endtag(self, tag: str) -> None:
        if tag != "br":
            self.partes.append(f"</{tag}>")

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.handle_starttag(tag, attrs)

    def handle_data(self, data: str) -> None:
        if self.contexto is None:
            self.partes.append(html.escape(data))
            return

        def sustituir(match: re.Match[str]) -> str:
            clave = match.group(1)
            if clave not in self.contexto:
                raise ValueError(f"variable sin valor: {clave}")
            return html.escape(self.contexto[clave]).replace("\n", "<br>")

        ultimo = 0
        for match in _VARIABLE.finditer(data):
            self.partes.append(html.escape(data[ultimo:match.start()]))
            self.partes.append(sustituir(match))
            ultimo = match.end()
        self.partes.append(html.escape(data[ultimo:]))


class _ValidarVariablesHTML(HTMLParser):
    def handle_data(self, data: str) -> None:
        resto = _VARIABLE.sub("", data)
        if "{{" in resto or "}}" in resto:
            raise ValueError("variable HTML incompleta o dividida entre etiquetas")


def sanear_html(html_origen: str) -> str:
    """Elimina etiquetas peligrosas y rechaza cualquier enlace no HTTP(S) absoluto."""
    validador = _ValidarEnlaces(convert_charrefs=True)
    validador.feed(html_origen)
    validador.close()
    limpio = nh3.clean(
        html_origen,
        tags=_ETIQUETAS,
        attributes={"a": {"href"}},
        url_schemes={"http", "https"},
        clean_content_tags={"script", "style"},
    )
    serializador = _SerializarHTML()
    serializador.feed(limpio)
    serializador.close()
    resultado = "".join(serializador.partes)
    validador_variables = _ValidarVariablesHTML(convert_charrefs=True)
    validador_variables.feed(resultado)
    validador_variables.close()
    return resultado


def renderizar_html(html_plantilla: str, contexto: dict[str, str]) -> str:
    """Sustituye variables solo en nodos de texto, nunca en atributos."""
    limpio = sanear_html(html_plantilla)
    serializador = _SerializarHTML(contexto)
    serializador.feed(limpio)
    serializador.close()
    return "".join(serializador.partes)


class _TextoPlano(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.partes: list[str] = []
        self.listas: list[tuple[str, int]] = []
        self.enlaces: list[str | None] = []

    def _salto(self) -> None:
        if self.partes and not self.partes[-1].endswith("\n"):
            self.partes.append("\n")

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "br":
            self.partes.append("\n")
        elif tag in {"p", "ul", "ol"}:
            self._salto()
            if tag in {"ul", "ol"}:
                self.listas.append((tag, 0))
        elif tag == "li":
            self._salto()
            if self.listas:
                tipo, contador = self.listas[-1]
                contador += 1
                self.listas[-1] = (tipo, contador)
                self.partes.append(f"{contador}. " if tipo == "ol" else "• ")
            else:
                self.partes.append("• ")
        elif tag == "a":
            self.enlaces.append(next(
                (valor for nombre, valor in attrs if nombre == "href"), None
            ))

    def handle_endtag(self, tag: str) -> None:
        if tag in {"p", "li", "ul", "ol"}:
            self._salto()
            if tag in {"ul", "ol"} and self.listas:
                self.listas.pop()
        elif tag == "a" and self.enlaces:
            href = self.enlaces.pop()
            if href:
                self.partes.append(f" ({href})")

    def handle_data(self, data: str) -> None:
        self.partes.append(data)


def texto_de_html(html_origen: str) -> str:
    """Deriva una alternativa legible sin etiquetas ni marcado HTML."""
    lector = _TextoPlano()
    lector.feed(sanear_html(html_origen))
    lector.close()
    return "".join(lector.partes).strip()


def html_desde_texto(texto: str) -> str:
    """Convierte texto existente a párrafos HTML escapados."""
    parrafos = re.split(r"\n\s*\n", texto.replace("\r\n", "\n").replace("\r", "\n"))
    return "".join(
        f"<p>{'<br>'.join(html.escape(linea) for linea in parrafo.split(chr(10)))}</p>"
        for parrafo in parrafos if parrafo.strip()
    )
