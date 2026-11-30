using PdfSharpCore.Drawing;
using PdfSharpCore.Pdf;

namespace server.Services.Theses
{
    /// <summary>
    /// Drawing primitives for the General "DEFENSE PROCEEDINGS" form — the ITE / IBE
    /// template. Plain letter pages (612x792 pt) with no ruled frame: coordinates are
    /// PDF points with y counted from the BOTTOM of the page (the y-flip into
    /// PdfSharp's top-down space happens inside <see cref="Text"/>), the same cursor
    /// model as <see cref="ProceedingsRenderer"/>:
    ///   Cursor — baseline the next line is drawn on,
    ///   Anchor — baseline of the last thing actually drawn.
    /// The template prints in Algerian / Century Gothic, neither of which is
    /// installed, so everything falls back to Arial at the sizes the source
    /// document's own measurements imply.
    /// </summary>
    internal sealed class GeneralProceedingsRenderer : IDisposable
    {
        // ── Page geometry ───────────────────────────────────────────────────
        public const double PageWidth = 612;
        public const double PageHeight = 792;

        public const double TextLeft = 65;
        public const double TextRight = 546;
        public const double WrapWidth = TextRight - TextLeft;

        /// <summary>Baseline a continuation page opens on (top margin 63 pt + ascent).</summary>
        public const double ContentTop = 718.6;

        /// <summary>Lowest baseline or table edge a page may use.</summary>
        public const double Bottom = 21.0;

        // ── Comment table (x is the same in either y direction) ──────────────
        public const double TableLeft = 72.0;
        public const double TableRight = 540.0;
        public const double TableSplit = 331.0;
        public const double HeaderRowHeight = 30.0;
        public const double RowMinHeight = 28.5;
        public const double LineStep = 13.6;

        /// <summary>Row top → first text baseline.</summary>
        public const double CellPadTop = 11.2;

        public const double BulletX = 97.0;
        public const double CommentX = 114.1;
        public const double CommentWidth = TableSplit - CommentX - 4.0;
        public const double ActionX = 337.0;
        public const double ActionWidth = TableRight - ActionX - 4.0;

        /// <summary>Gap from a block's heading baseline down to the table's top border.</summary>
        public const double HeadingToTable = 4.6;

        // ── Fonts ───────────────────────────────────────────────────────────
        public XFont School { get; } = new XFont("Arial", 14, XFontStyle.Bold);
        public XFont Address { get; } = new XFont("Arial", 10.5, XFontStyle.Regular);
        public XFont Heading { get; } = new XFont("Arial", 12, XFontStyle.Bold);
        public XFont Subtitle { get; } = new XFont("Arial", 12.5, XFontStyle.Regular);
        public XFont DateFont { get; } = new XFont("Arial", 14, XFontStyle.Regular);
        public XFont Info { get; } = new XFont("Arial", 11, XFontStyle.Regular);
        public XFont InfoBold { get; } = new XFont("Arial", 11, XFontStyle.Bold);
        public XFont Body { get; } = new XFont("Arial", 11.5, XFontStyle.Regular);
        public XFont BodyBold { get; } = new XFont("Arial", 11.5, XFontStyle.Bold);
        public XFont TableHead { get; } = new XFont("Arial", 10, XFontStyle.Bold);
        public XFont Small { get; } = new XFont("Arial", 11, XFontStyle.Regular);
        public XFont Panel { get; } = new XFont("Arial", 10.5, XFontStyle.Bold);
        public XFont Note { get; } = new XFont("Arial", 11.5, XFontStyle.Regular);
        public XFont NoteBold { get; } = new XFont("Arial", 11.5, XFontStyle.Bold);

        public static readonly XPen TablePen = new XPen(XBrushes.Black, 0.9);
        private static readonly XPen RulePen = new XPen(XBrushes.Black, 1.0);

        /// <summary>The template's header-cell fill (9CC2E5).</summary>
        public static readonly XSolidBrush HeaderFill = new XSolidBrush(XColor.FromArgb(255, 0x9C, 0xC2, 0xE5));

        private readonly PdfDocument _document;
        private bool _disposed;

        public XGraphics G { get; private set; } = null!;
        public PdfPage Page { get; private set; } = null!;
        public int PageNumber { get; private set; }

        /// <summary>Baseline the next line is drawn on.</summary>
        public double Cursor { get; set; }

        /// <summary>Baseline of the last drawn element.</summary>
        public double Anchor { get; set; }

        /// <summary>The school seal drawn behind the first page's header.</summary>
        public XImage? SealImage { get; }

        public GeneralProceedingsRenderer(PdfDocument document, XImage? sealImage)
        {
            _document = document;
            SealImage = sealImage;
            StartPage(first: true);
        }

        public void NewPage() => StartPage(first: false);

        private void StartPage(bool first)
        {
            if (G != null) G.Dispose();

            PageNumber = first ? 1 : PageNumber + 1;
            Page = _document.AddPage();
            Page.Width = PageWidth;
            Page.Height = PageHeight;
            G = XGraphics.FromPdfPage(Page);

            Cursor = ContentTop;
            Anchor = ContentTop;
        }

        // ── Paging ──────────────────────────────────────────────────────────

        public bool Fits(double y) => y >= Bottom;

        /// <summary>Returns <paramref name="y"/>, or the top of a fresh page when it does not fit.</summary>
        public double Fit(double y)
        {
            if (Fits(y)) return y;
            NewPage();
            return Cursor;
        }

        public void MoveTo(double y)
        {
            Cursor = y;
            Anchor = y;
        }

        /// <summary>Leaves the cursor <paramref name="distance"/> below the last drawn line.</summary>
        public void Space(double distance) => Cursor = Anchor - distance;

        // ── Drawing ─────────────────────────────────────────────────────────

        public void Text(string text, XFont font, double x, double y)
        {
            if (!string.IsNullOrEmpty(text))
                G.DrawString(text, font, XBrushes.Black, new XPoint(x, PageHeight - y));

            Cursor = y;
            Anchor = y;
        }

        /// <summary>Draws <paramref name="text"/> centred in the text column (the template centres its header lines there).</summary>
        public void Centered(string text, XFont font, double y)
        {
            if (string.IsNullOrEmpty(text)) { MoveTo(y); return; }

            const double center = 305.5;   // (65 + 546) / 2 — the column the form prints in
            Text(text, font, center - Measure(text, font) / 2, y);
        }

        /// <summary>Draws <paramref name="text"/> at <paramref name="x"/>, shrinking the font when it would overrun <paramref name="maxWidth"/>.</summary>
        public void TextFitted(string text, XFont font, double x, double y, double maxWidth, XFontStyle style = XFontStyle.Regular)
        {
            var width = Measure(text, font);
            if (width > maxWidth && width > 0)
                font = new XFont("Arial", Math.Max(6.5, font.Size * maxWidth / width), style);

            Text(text, font, x, y);
        }

        /// <summary>Font sized down just far enough for <paramref name="text"/> to fit <paramref name="maxWidth"/>.</summary>
        public XFont FittedFont(string text, XFont font, double maxWidth)
        {
            var width = Measure(text, font);
            if (width <= maxWidth || width <= 0) return font;
            return new XFont("Arial", Math.Max(6.5, font.Size * maxWidth / width), font.Style);
        }

        /// <summary>Horizontal rule; leaves the cursor and anchor on it.</summary>
        public void Line(double y, double x1, double x2)
        {
            G.DrawLine(RulePen, x1, PageHeight - y, x2, PageHeight - y);
            Cursor = y;
            Anchor = y;
        }

        /// <summary>Vertical rule between two bottom-up y values; does not move the cursor.</summary>
        public void Vertical(double x, double yTop, double yBottom)
            => G.DrawLine(TablePen, x, PageHeight - yTop, x, PageHeight - yBottom);

        /// <summary>
        /// Filled / outlined rectangle hanging from <paramref name="yTop"/> (the
        /// bottom-up coordinate of its top edge) — used for the comment table's
        /// header row and its rules. Does not move the cursor.
        /// </summary>
        public void Rect(double x, double yTop, double width, double height, XBrush? fill, XPen? pen)
        {
            var rect = new XRect(x, PageHeight - yTop, width, height);
            if (fill != null) G.DrawRectangle(fill, rect);
            if (pen != null) G.DrawRectangle(pen, rect);
        }

        /// <summary>The school seal, drawn behind the header text.</summary>
        public void DrawSeal(double x, double yTop, double width, double height)
        {
            if (SealImage == null) return;
            G.DrawImage(SealImage, x, PageHeight - yTop, width, height);
        }

        // ── Measuring ───────────────────────────────────────────────────────

        public double Measure(string text, XFont font)
            => string.IsNullOrEmpty(text) ? 0 : G.MeasureString(text, font).Width;

        /// <summary>Greedy word wrap; hard-splits words wider than the column.</summary>
        public List<string> Wrap(string text, XFont font, double maxWidth)
        {
            var lines = new List<string>();
            if (maxWidth <= 0) return lines;

            foreach (var paragraph in (text ?? string.Empty).Replace("\r", string.Empty).Split('\n'))
            {
                var words = paragraph.Split(' ', StringSplitOptions.RemoveEmptyEntries);
                if (words.Length == 0)
                {
                    lines.Add(string.Empty);
                    continue;
                }

                var current = Measure(words[0], font) <= maxWidth
                    ? words[0]
                    : HardWrap(words[0], font, maxWidth, lines);

                foreach (var word in words.Skip(1))
                {
                    var candidate = $"{current} {word}";
                    if (Measure(candidate, font) <= maxWidth)
                    {
                        current = candidate;
                        continue;
                    }

                    lines.Add(current);
                    current = Measure(word, font) <= maxWidth
                        ? word
                        : HardWrap(word, font, maxWidth, lines);
                }

                lines.Add(current);
            }

            return lines;
        }

        private string HardWrap(string word, XFont font, double maxWidth, List<string> lines)
        {
            var chunk = string.Empty;
            foreach (var ch in word)
            {
                var candidate = chunk + ch;
                if (chunk.Length > 0 && Measure(candidate, font) > maxWidth)
                {
                    lines.Add(chunk);
                    chunk = ch.ToString();
                }
                else
                {
                    chunk = candidate;
                }
            }

            return chunk;
        }

        public void Dispose()
        {
            if (_disposed) return;
            _disposed = true;
            G?.Dispose();
            SealImage?.Dispose();
        }
    }
}
