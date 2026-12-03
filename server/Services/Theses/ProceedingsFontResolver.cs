using System.Collections.Concurrent;
using PdfSharpCore.Fonts;

namespace server.Services.Theses
{
    /// <summary>
    /// PdfSharpCore ships no fonts of its own. On a bare Linux container the
    /// default resolver finds nothing installed and every
    /// <c>new XFont("Arial", …)</c> throws
    /// <c>"No fonts installed on this device!"</c> — which is exactly what the
    /// proceedings renderers use for every piece of text.
    ///
    /// This resolver maps the requested family to a real sans-serif face that
    /// exists on the host:
    ///   • Windows (local development) → Arial from %WINDIR%\Fonts;
    ///   • Linux (the deployed container) → Liberation Sans, installed by the
    ///     Dockerfile. Liberation Sans is metrically compatible with Arial, so
    ///     the generated PDF keeps the same line breaks and column widths.
    ///
    /// It must be registered once in <c>Program.cs</c> before any XFont is
    /// created: PdfSharpCore refuses to swap resolvers after the font factory
    /// has been used.
    /// </summary>
    public sealed class ProceedingsFontResolver : IFontResolver
    {
        // Internal face keys handed to GetFont — never shown to the renderer.
        private const string RegularFace = "monteai-sans-regular";
        private const string BoldFace = "monteai-sans-bold";
        private const string ItalicFace = "monteai-sans-italic";
        private const string BoldItalicFace = "monteai-sans-bold-italic";

        /// <summary>
        /// Font families in preference order. The first one whose regular face
        /// is present on disk wins. Arial is listed first so local Windows
        /// builds keep using the exact face the templates were laid out with.
        /// </summary>
        private static readonly FontSet[] PreferredSets =
        {
            new("Arial",
                "arial.ttf", "arialbd.ttf", "ariali.ttf", "arialbi.ttf"),
            new("Liberation Sans",
                "LiberationSans-Regular.ttf", "LiberationSans-Bold.ttf",
                "LiberationSans-Italic.ttf", "LiberationSans-BoldItalic.ttf"),
            new("DejaVu Sans",
                "DejaVuSans.ttf", "DejaVuSans-Bold.ttf",
                "DejaVuSans-Oblique.ttf", "DejaVuSans-BoldOblique.ttf"),
            new("Noto Sans",
                "NotoSans-Regular.ttf", "NotoSans-Bold.ttf",
                "NotoSans-Italic.ttf", "NotoSans-BoldItalic.ttf"),
        };

        private readonly IReadOnlyDictionary<string, string> _faces;
        private readonly ConcurrentDictionary<string, byte[]> _fontData = new(StringComparer.Ordinal);
        private readonly bool _hasRealItalic;

        private ProceedingsFontResolver(
            IReadOnlyDictionary<string, string> faces,
            string? fontSetName,
            string? regularFontPath,
            bool hasRealItalic,
            string searchDescription)
        {
            _faces = faces;
            FontSetName = fontSetName;
            RegularFontPath = regularFontPath;
            _hasRealItalic = hasRealItalic;
            SearchDescription = searchDescription;
        }

        /// <summary>The renderers ask for "Arial"; that is the family to satisfy.</summary>
        public string DefaultFontName => "Arial";

        /// <summary>Name of the matched family, or null when nothing was found.</summary>
        public string? FontSetName { get; }

        /// <summary>Full path of the regular face that will be embedded.</summary>
        public string? RegularFontPath { get; }

        /// <summary>Where the resolver looked — included in failure messages.</summary>
        public string SearchDescription { get; }

        /// <summary>Human-readable summary for the startup log.</summary>
        public string Describe() => FontSetName is null
            ? $"none found (searched {SearchDescription})"
            : $"{FontSetName} -> {RegularFontPath}";

        /// <summary>
        /// Builds the resolver for this machine. Never throws for missing
        /// fonts: the server must still start (chat, catalog, …) and only the
        /// proceedings endpoint fails, with a message that names the paths.
        /// </summary>
        public static ProceedingsFontResolver Create()
        {
            var roots = GetFontRoots();
            var index = IndexFonts(roots);
            var searchDescription = $"{string.Join(", ", roots)} (for {string.Join(" / ", PreferredSets.Select(s => s.Label))})";

            foreach (var set in PreferredSets)
            {
                if (!index.TryGetValue(set.Regular, out var regular)) continue;

                var bold = index.TryGetValue(set.Bold, out var boldPath) ? boldPath : regular;
                var hasItalic = index.TryGetValue(set.Italic, out var italicPath);
                var italic = hasItalic ? italicPath! : regular;
                var boldItalic = index.TryGetValue(set.BoldItalic, out var boldItalicPath)
                    ? boldItalicPath
                    : bold;

                var faces = new Dictionary<string, string>(StringComparer.Ordinal)
                {
                    [RegularFace] = regular,
                    [BoldFace] = bold,
                    [ItalicFace] = italic,
                    [BoldItalicFace] = boldItalic,
                };

                return new ProceedingsFontResolver(
                    faces, set.Label, regular, hasItalic, searchDescription);
            }

            return new ProceedingsFontResolver(
                new Dictionary<string, string>(StringComparer.Ordinal),
                fontSetName: null,
                regularFontPath: null,
                hasRealItalic: false,
                searchDescription);
        }

        public FontResolverInfo ResolveTypeface(string familyName, bool isBold, bool isItalic)
        {
            if (_faces.Count == 0)
            {
                throw new InvalidOperationException(
                    "No usable PDF font was found. Proceedings generation needs Arial " +
                    "(Windows) or Liberation Sans (Linux). Searched: " + SearchDescription);
            }

            // Every requested family ("Arial", and any future one) resolves to
            // the selected set, so a font-name change can never re-break PDFs.
            if (isBold && isItalic)
                return new FontResolverInfo(BoldItalicFace, false, !_hasRealItalic);
            if (isBold)
                return new FontResolverInfo(BoldFace);
            if (isItalic)
                return new FontResolverInfo(ItalicFace, false, !_hasRealItalic);
            return new FontResolverInfo(RegularFace);
        }

        public byte[] GetFont(string faceName)
        {
            if (!_faces.TryGetValue(faceName, out var path))
            {
                throw new InvalidOperationException(
                    $"Unknown PDF font face '{faceName}'. Available: {string.Join(", ", _faces.Keys)}");
            }

            return _fontData.GetOrAdd(faceName, _ => File.ReadAllBytes(path));
        }

        private static IEnumerable<string> GetFontRoots()
        {
            if (OperatingSystem.IsWindows())
            {
                var windowsDirectory = Environment.GetEnvironmentVariable("WINDIR");
                if (!string.IsNullOrWhiteSpace(windowsDirectory))
                {
                    yield return Path.Combine(windowsDirectory, "Fonts");
                }

                yield return @"C:\Windows\Fonts";
                yield break;
            }

            yield return "/usr/share/fonts";
            yield return "/usr/local/share/fonts";

            var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            if (!string.IsNullOrWhiteSpace(home))
            {
                yield return Path.Combine(home, ".fonts");
            }

            // Optional: fonts copied next to the published app (assets/fonts).
            // Not shipped today, but keeps a future bundled-font fallback free.
            yield return Path.Combine(AppContext.BaseDirectory, "assets", "fonts");
        }

        private static Dictionary<string, string> IndexFonts(IEnumerable<string> roots)
        {
            // File name (case-insensitive) → first full path found. Font file
            // names are unique per family, which is all this resolver needs.
            var index = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

            foreach (var root in roots.Distinct(StringComparer.OrdinalIgnoreCase))
            {
                if (!Directory.Exists(root)) continue;

                try
                {
                    foreach (var file in Directory.EnumerateFiles(root, "*.ttf", SearchOption.AllDirectories))
                    {
                        index.TryAdd(Path.GetFileName(file), file);
                    }
                }
                catch (Exception)
                {
                    // Unreadable font directory (permissions, broken symlink) —
                    // skip it; another root may still provide the face.
                }
            }

            return index;
        }

        private sealed record FontSet(string Label, string Regular, string Bold, string Italic, string BoldItalic);
    }
}
