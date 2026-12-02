"""Tests for PDF page numbers: which pages each passage spans, stored and shown as sources."""

from __future__ import annotations

import asyncio
import re
from typing import Any, cast

import fitz  # PyMuPDF
import pytest

from serverless.backend import index as backend


def _pages(count: int, words_per_page: int = 60) -> list[tuple[int, str]]:
    """Numbered pages whose words name their page, like "p3w17", so a chunk shows its pages."""
    return [(n, " ".join(f"p{n}w{i}" for i in range(words_per_page))) for n in range(1, count + 1)]


def _pages_named(text: str) -> set[int]:
    """The pages whose words appear in this text."""
    return {int(n) for n in re.findall(r"\bp(\d+)w\d+", text)}


def _pdf(*page_texts: str) -> bytes:
    """A PDF with one page per text; an empty text makes a blank page."""
    doc = fitz.open()
    try:
        for text in page_texts:
            page = doc.new_page()
            if text:
                page.insert_text((72, 72), text)
        return doc.tobytes()
    finally:
        doc.close()


def test_chunk_texts_match_chunk_by_tokens() -> None:
    """Keeping pages changes no chunk's text: same as chunking the joined pages."""
    pages = _pages(5)
    joined = "\n\n".join(text for _, text in pages)

    chunks = backend.chunk_pages_by_tokens(pages, chunk_tokens=80, overlap_tokens=20)

    assert [c["text"] for c in chunks] == backend.chunk_by_tokens(joined, 80, 20)
    assert len(chunks) > 5


def test_each_chunk_spans_exactly_the_pages_its_words_come_from() -> None:
    """A chunk's page range runs from its first word's page to its last word's page."""
    chunks = backend.chunk_pages_by_tokens(_pages(6), chunk_tokens=70, overlap_tokens=15)

    for chunk in chunks:
        named = _pages_named(chunk["text"])
        assert (chunk["page_start"], chunk["page_end"]) == (min(named), max(named)), chunk


def test_some_chunks_cross_a_page_break() -> None:
    """Chunks that run over a page break name both pages."""
    chunks = backend.chunk_pages_by_tokens(_pages(4), chunk_tokens=100, overlap_tokens=10)

    assert any(c["page_start"] < c["page_end"] for c in chunks)


def test_a_short_document_is_one_chunk_over_all_its_pages() -> None:
    """Text that fits in one chunk spans from its first page to its last."""
    chunks = backend.chunk_pages_by_tokens(
        [(1, "Intro."), (2, "Body."), (3, "End.")], chunk_tokens=500, overlap_tokens=50
    )

    assert chunks == [{"text": "Intro.\n\nBody.\n\nEnd.", "page_start": 1, "page_end": 3}]


def test_blank_pages_are_skipped_but_keep_the_real_page_numbers() -> None:
    """A page with no text is left out, and later pages keep their numbers."""
    chunks = backend.chunk_pages_by_tokens(
        [(1, "  "), (2, "Only page two has text."), (3, "")],
        chunk_tokens=500,
        overlap_tokens=50,
    )

    assert chunks == [{"text": "Only page two has text.", "page_start": 2, "page_end": 2}]


def test_no_text_gives_no_chunks() -> None:
    """Pages with nothing on them give no chunks at all."""
    assert backend.chunk_pages_by_tokens([(1, ""), (2, " \n")], 100, 10) == []
    assert backend.chunk_pages_by_tokens([], 100, 10) == []


def test_overlap_must_be_smaller_than_the_chunk() -> None:
    """The same guard as chunk_by_tokens."""
    with pytest.raises(ValueError):
        backend.chunk_pages_by_tokens(_pages(1), chunk_tokens=10, overlap_tokens=10)


def test_non_ascii_text_maps_to_the_right_pages() -> None:
    """Multi-byte characters (accents, euro signs, dashes) don't shift the page mapping."""
    pages = [(n, " ".join(f"p{n}w{i} café €5\u2013€7" for i in range(30))) for n in range(1, 5)]
    chunks = backend.chunk_pages_by_tokens(pages, chunk_tokens=60, overlap_tokens=10)

    for chunk in chunks:
        named = _pages_named(chunk["text"])
        if named:
            assert chunk["page_start"] <= min(named)
            assert chunk["page_end"] >= max(named)
            assert chunk["page_end"] - chunk["page_start"] <= max(named) - min(named) + 1


def test_extract_pdf_pages_numbers_pages_from_one_and_skips_blank_ones() -> None:
    """Page numbers are the PDF's own: 1 for the first page, blank pages still counted."""
    pages = backend._extract_pdf_pages(_pdf("First page", "", "Third page"))

    assert pages == [(1, "First page"), (3, "Third page")]


def test_uploaded_pdfs_keep_page_numbers_on_every_chunk() -> None:
    """A PDF's chunks carry their pages and their index, ready for /embed-batch."""
    file = backend._make_file_obj(_pdf("Alpha on one", "", "Gamma on three"), "Case.pdf")

    chunks = backend.extract_structured_chunks(cast("Any", file))

    assert chunks == [
        {
            "text": "Alpha on one\n\nGamma on three",
            "page_start": 1,
            "page_end": 3,
            "chunk_index": 0,
        }
    ]


def test_other_files_have_no_page_numbers() -> None:
    """Only PDFs have pages; a text file's chunks don't claim any."""
    file = backend._make_file_obj(b"Plain notes.", "n.txt")

    chunks = backend.extract_structured_chunks(cast("Any", file))

    assert chunks == [{"text": "Plain notes.", "chunk_index": 0}]


@pytest.mark.parametrize(
    ("values", "expected"),
    [
        ({"page_start": 4, "page_end": 5}, {"page_start": 4, "page_end": 5}),
        ({"page_start": 4.0, "page_end": 4.0}, {"page_start": 4, "page_end": 4}),  # Pinecone
        ({"page_start": 4}, {}),
        ({}, {}),
        (None, {}),
        ({"page_start": 0, "page_end": 1}, {}),
        ({"page_start": 5, "page_end": 4}, {}),
        ({"page_start": "4", "page_end": "5"}, {}),
        ({"page_start": True, "page_end": True}, {}),
    ],
)
def test_page_fields_keeps_only_valid_page_ranges(
    values: dict[str, Any] | None, expected: dict[str, int]
) -> None:
    """Pages come back as ints, or not at all."""
    assert backend.page_fields(values) == expected


def test_page_labels() -> None:
    """One page reads "p. 4", a range "pp. 4-5", and no pages nothing."""
    assert backend.page_label({"page_start": 4.0, "page_end": 4.0}) == "p. 4"
    assert backend.page_label({"page_start": 4, "page_end": 5}) == "pp. 4-5"
    assert backend.page_label({}) == ""


def test_embed_and_store_saves_pages_only_for_chunks_that_have_them(monkeypatch) -> None:
    """Page numbers go into Pinecone with the chunk; chunks without pages get none."""
    captured: dict[str, Any] = {}

    async def fake_embed(texts: list[str]) -> list[list[float]]:
        """Return one trivial embedding per input text."""
        return [[0.0] for _ in texts]

    monkeypatch.setattr(backend, "generate_embeddings_batch", fake_embed)
    monkeypatch.setattr(backend, "store_chunks", lambda records: captured.update(records=records))

    batch = [
        {"text": "c0", "chunk_index": 0, "page_start": 1, "page_end": 2},
        {"text": "c1", "chunk_index": 1},
    ]
    asyncio.run(backend._embed_and_store("doc_1", "f.pdf", "2026-01-01T00:00:00Z", 2, batch))

    first, second = (r["metadata"] for r in captured["records"])
    assert (first["page_start"], first["page_end"]) == (1, 2)
    assert "page_start" not in second
    assert "page_end" not in second


def test_the_model_sees_each_excerpts_pages() -> None:
    """The source label the model reads includes the page, so its answer can cite it."""
    excerpt = {
        "text": "Revenue grew 12%.",
        "filename": "Week 1/Case.pdf",
        "score": 0.9,
        "document_id": "doc",
        "metadata": {"page_start": 7.0, "page_end": 7.0},
    }
    old = {**excerpt, "filename": "Old.pdf", "metadata": {}}

    content = backend.build_messages("q", [excerpt, old])[-1]["content"]

    assert "[Source: Week 1/Case.pdf, p. 7]\nRevenue grew 12%." in content
    assert "[Source: Old.pdf]\n" in content
