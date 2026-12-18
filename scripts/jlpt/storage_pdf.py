import sys

import pymupdf


def compress(source, destination, expected_pages):
    with pymupdf.open(source, filetype='pdf') as document:
        if document.needs_pass or (document.metadata.get('encryption') and not document.permissions & pymupdf.PDF_PERM_COPY):
            raise ValueError('Cannot store a password-protected PDF')
        if len(document) != expected_pages:
            raise ValueError('Source PDF page count differs from the scan')
        page_geometry = [(tuple(page.rect), page.rotation) for page in document]
        # Recompress images without flattening the PDF or dropping its searchable text.
        if hasattr(document, 'rewrite_images'):
            document.rewrite_images(dpi_threshold=280, dpi_target=220, quality=86, bitonal=False)
        document.save(destination, garbage=4, deflate=True, deflate_images=True,
                      deflate_fonts=True, use_objstms=1)
    with pymupdf.open(destination, filetype='pdf') as compressed:
        if [(tuple(page.rect), page.rotation) for page in compressed] != page_geometry:
            raise ValueError('PDF geometry changed during compression')


def render(source, number):
    with pymupdf.open(source, filetype='pdf') as document:
        page = document[number - 1]
        scale = min(180 / 72, 2700 / max(page.rect.width, page.rect.height))
        pixmap = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), alpha=False)
        sys.stdout.buffer.write(pixmap.tobytes('jpeg', jpg_quality=85))


if __name__ == '__main__':
    action, source, *args = sys.argv[1:]
    if action == 'compress':
        compress(source, args[0], int(args[1]))
    elif action == 'render':
        render(source, int(args[0]))
    else:
        raise ValueError('Unknown PDF operation')
