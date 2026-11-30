using PdfSharpCore.Drawing;
using server.Models.DTOs.Thesis;
using static server.Services.Theses.GeneralProceedingsRenderer;

namespace server.Services.Theses
{
    /// <summary>
    /// Section drawing for the General "DEFENSE PROCEEDINGS (Final Defense)" form —
    /// the template the ITE / IBE groups get instead of the department's 10-section
    /// ICS form (see ClassifyTemplate in ProceedingsRepository). Positions are a
    /// transcription of the attached Proceedings-in-CdM docx: a centred seal header,
    /// a Name/Program line, the working title, panelists and adviser between two
    /// hairlines, one bordered comment table per commenter, then the signature
    /// block. Every element measures its gap from the previous one, so a longer
    /// name list, an extra panelist or a taller table simply shifts what follows.
    /// </summary>
    public partial class ProceedingsService
    {
        // ── General template geometry (PDF points, y from the page bottom) ─────
        private const double GeneralSchoolY = 702.5;        // "COLEGIO DE MONTALBAN"
        private const double GeneralAddressY = 681.75;      // campus address line
        private const double GeneralProceedingsY = 623.75;  // "DEFENSE PROCEEDINGS"
        private const double GeneralDefenseY = 609.75;      // "(Final Defense)"
        private const double GeneralDateY = 593.75;         // long defense date
        private const double GeneralSealTop = 757.0;        // seal image top edge (35 pt from the page top)
        private const double GeneralSealX = 81.0;
        private const double GeneralSealWidth = 93.1;
        private const double GeneralSealHeight = 92.15;

        private const double GeneralNameY = 565.4;          // "Name:" / "Program:" line
        private const double GeneralNameX = 77.0;
        private const double GeneralProgramX = 390.0;       // the template's tab stop
        private const double GeneralTitleX = 179.0;         // working title indent
        private const double GeneralTitleStep = 13.4;
        private const double GeneralLabelGap = 14.7;        // name line → "Working Title:"
        private const double GeneralTitleGap = 12.8;        // label → title
        private const double GeneralRuleGap = 26.0;         // title → first hairline
        private const double GeneralPanelistsGap = 24.1;    // hairline → "Panelists:"
        private const double GeneralPanelistStep = 13.8;
        private const double GeneralAdviserGap = 27.6;      // last panelist → "Adviser:"
        private const double GeneralAdviserNameGap = 14.0;
        private const double GeneralRule2Gap = 5.1;         // adviser name → second hairline
        private const double GeneralFirstBlockGap = 42.3;   // hairline → first comment heading
        private const double GeneralNextBlockGap = 30.1;    // table bottom → next heading
        private const double GeneralSignaturesGap = 38.7;   // last table → "Approved by:"
        private const double GeneralSignatureHeight = 246.5;// "Approved by:" → "Research Adviser"

        private const double GeneralRule1Offset = 43.0;
        private const double GeneralPanelRow1Offset = 63.3;
        private const double GeneralRule2Offset = 124.75;
        private const double GeneralPanelRow2Offset = 145.0;
        private const double GeneralNotedByOffset = 197.0;
        private const double GeneralAdviserLineOffset = 233.0;
        private const double GeneralAdviserRoleOffset = 246.5;

        private const double GeneralTableHeadBaseline = 10.0; // table top → header text baseline
        private const double GeneralApprovedX = 72.0;
        private const double GeneralPanelX = 108.0;
        private const double GeneralPanelRightX = 364.1;
        private const double GeneralNotedX = 359.0;
        private const double GeneralRuleSeg1Right = 281.0;
        private const double GeneralRuleSeg2Left = 326.0;
        private const double GeneralRuleSeg2Right = 534.0;

        private static readonly string GeneralAddress = "Kasiglahan Village, San Jose, Montalban, Rizal";

        /// <summary>Draws the whole General form: header, info block, panel, comment tables, signatures.</summary>
        private static void DrawGeneralProceedings(
            GeneralProceedingsRenderer r,
            ProceedingsDataDto data,
            IReadOnlyList<CommentBlock> blocks)
        {
            DrawGeneralHeader(r, data);
            DrawGeneralInfo(r, data);
            DrawGeneralPanel(r, data);

            // A group with no panel and no comments still prints one empty table,
            // the way the blank form does.
            IReadOnlyList<CommentBlock> list = blocks.Count == 0
                ? [new CommentBlock(string.Empty, string.Empty, [])]
                : blocks;

            r.Space(GeneralFirstBlockGap);
            for (var i = 0; i < list.Count; i++)
            {
                if (i > 0) r.Space(GeneralNextBlockGap);
                DrawGeneralBlock(r, list[i]);
            }

            DrawGeneralSignatures(r, data);
        }

        // ── Header block (seal + school name, always page 1) ───────────────────

        private static void DrawGeneralHeader(GeneralProceedingsRenderer r, ProceedingsDataDto data)
        {
            // The seal sits behind the text, flush with the template's own anchor.
            r.DrawSeal(GeneralSealX, GeneralSealTop, GeneralSealWidth, GeneralSealHeight);

            r.Centered("COLEGIO DE MONTALBAN", r.School, GeneralSchoolY);
            r.Centered(GeneralAddress, r.Address, GeneralAddressY);
            r.Centered("DEFENSE PROCEEDINGS", r.Heading, GeneralProceedingsY);
            r.Centered("(Final Defense)", r.Subtitle, GeneralDefenseY);
            r.Centered(
                data.DefenseDate is { } date ? LongDate(date) : string.Empty,
                r.DateFont,
                GeneralDateY);
        }

        // ── Name / Program / Working Title ─────────────────────────────────────

        private static void DrawGeneralInfo(GeneralProceedingsRenderer r, ProceedingsDataDto data)
        {
            r.MoveTo(GeneralNameY);

            // "Name: <members …>" may wrap; "Program: <programs …>" shares the
            // first line from the template's tab stop and prints at the same
            // font size as the name line (no auto-shrink).
            const string nameLabel = "Name: ";
            var nameLabelWidth = r.Measure(nameLabel, r.InfoBold);
            var names = string.Join(", ", data.Members
                .Select(m => m.Name?.Trim())
                .Where(n => !string.IsNullOrWhiteSpace(n)));
            var nameLines = r.Wrap(names, r.Info, GeneralProgramX - 12 - (GeneralNameX + nameLabelWidth));
            if (nameLines.Count == 0) nameLines.Add(string.Empty);

            r.Text("Name:", r.InfoBold, GeneralNameX, GeneralNameY);
            r.Text(nameLines[0], r.Info, GeneralNameX + nameLabelWidth, GeneralNameY);

            var lastNameY = GeneralNameY;
            for (var i = 1; i < nameLines.Count; i++)
            {
                lastNameY -= GeneralTitleStep;
                r.Text(nameLines[i], r.Info, GeneralNameX + nameLabelWidth, lastNameY);
            }

            const string programLabel = "Program: ";
            var programLabelWidth = r.Measure(programLabel, r.InfoBold);
            r.Text("Program:", r.InfoBold, GeneralProgramX, GeneralNameY);

            var programs = string.Join(", ", data.Programs.Where(p => !string.IsNullOrWhiteSpace(p)));
            if (programs.Length > 0)
            {
                r.Text(programs, r.Info, GeneralProgramX + programLabelWidth, GeneralNameY);
            }

            r.MoveTo(lastNameY);

            r.Space(GeneralLabelGap);
            var labelY = r.Fit(r.Cursor);
            r.Text("Working Title:", r.Heading, GeneralNameX, labelY);

            r.Space(GeneralTitleGap);
            var titleY = r.Fit(r.Cursor);
            var titleLines = r.Wrap(data.WorkingTitle ?? string.Empty, r.Body, TextRight - GeneralTitleX);
            if (titleLines.Count == 0) titleLines.Add(string.Empty);

            for (var i = 0; i < titleLines.Count; i++)
                r.Text(titleLines[i], r.Body, GeneralTitleX, titleY - i * GeneralTitleStep);

            r.MoveTo(titleY - (titleLines.Count - 1) * GeneralTitleStep);
        }

        // ── Panelists + adviser between the two hairlines ──────────────────────

        private static void DrawGeneralPanel(GeneralProceedingsRenderer r, ProceedingsDataDto data)
        {
            r.Space(GeneralRuleGap);
            var rule1 = r.Fit(r.Cursor);
            r.Line(rule1, TableLeft, TableRight);

            r.Space(GeneralPanelistsGap);
            var labelY = r.Fit(r.Cursor);
            r.Text("Panelists:", r.Body, TableLeft, labelY);

            foreach (var panelist in data.Panelists)
            {
                r.Space(GeneralPanelistStep);
                var y = r.Fit(r.Cursor);
                r.Text($"{panelist.Name?.Trim()} – {GeneralRoleLabel(panelist.Role)}", r.Body, 108, y);
            }

            r.Space(GeneralAdviserGap);
            var adviserLabelY = r.Fit(r.Cursor);
            r.Text("Adviser:", r.Body, TextLeft, adviserLabelY);

            r.Space(GeneralAdviserNameGap);
            var adviserY = r.Fit(r.Cursor);
            r.Text(data.AdviserName?.Trim() ?? string.Empty, r.Body, 108, adviserY);

            r.Space(GeneralRule2Gap);
            var rule2 = r.Fit(r.Cursor);
            r.Line(rule2, TableLeft, TableRight);
        }

        /// <summary>Panelist designation the template words it ("Chairman" / "Member").</summary>
        private static string GeneralRoleLabel(string? role)
        {
            if (string.IsNullOrWhiteSpace(role)) return "Member";
            if (role.Contains("chair", StringComparison.OrdinalIgnoreCase)) return "Chairman";
            if (role.Contains("member", StringComparison.OrdinalIgnoreCase)) return "Member";
            return role.Trim();
        }

        // ── One commenter: heading + bordered comment table ────────────────────

        private static void DrawGeneralBlock(GeneralProceedingsRenderer r, CommentBlock block)
        {
            // Keep the heading with its header row and at least one body row.
            var needed = HeadingToTable + HeaderRowHeight + RowMinHeight;
            if (r.Cursor - needed < Bottom) r.NewPage();

            var heading = r.Cursor;
            r.Text(GeneralBlockHeading(block), r.Body, TableLeft, heading);
            DrawGeneralCommentTable(r, block);
        }

        private static string GeneralBlockHeading(CommentBlock block)
        {
            var name = block.Name?.Trim();
            if (!string.IsNullOrWhiteSpace(name)) return name;
            var role = block.Role?.Trim();
            return string.IsNullOrWhiteSpace(role) ? string.Empty : role;
        }

        private static void DrawGeneralCommentTable(
            GeneralProceedingsRenderer r,
            CommentBlock block)
        {
            var annotations = block.Comments;
            var count = Math.Max(1, annotations.Count);

            var tableTop = r.Anchor - HeadingToTable;
            var rowTop = DrawGeneralTableHeader(r, tableTop);

            for (var i = 0; i < count; i++)
            {
                var comment = string.Empty;
                var action = string.Empty;
                if (i < annotations.Count)
                {
                    var annotation = annotations[i];
                    comment = string.IsNullOrWhiteSpace(annotation.Comment)
                        ? "(no comment)"
                        : annotation.Comment.Trim();
                    action = ResponseText(annotation);
                }

                var commentLines = r.Wrap(comment, r.Body, CommentWidth);
                var actionLines = r.Wrap(action, r.Body, ActionWidth);
                var lines = Math.Max(1, Math.Max(commentLines.Count, actionLines.Count));
                var height = Math.Max(RowMinHeight, lines * LineStep + 1.3);

                if (rowTop - height < Bottom)
                {
                    // Continuation: fresh page with the column header repeated.
                    r.NewPage();
                    rowTop = DrawGeneralTableHeader(r, PageHeight - 63.0);
                }

                DrawGeneralRow(r, rowTop, height, commentLines, actionLines);
                rowTop -= height;
            }

            r.MoveTo(rowTop);
        }

        /// <summary>Blue column header; returns the top of the first body row.</summary>
        private static double DrawGeneralTableHeader(GeneralProceedingsRenderer r, double tableTop)
        {
            r.Rect(TableLeft, tableTop, TableRight - TableLeft, HeaderRowHeight, HeaderFill, TablePen);
            r.Vertical(TableSplit, tableTop, tableTop - HeaderRowHeight);

            var baseline = tableTop - GeneralTableHeadBaseline;
            r.Text("Comments/Suggestions/Recommendations", r.TableHead, TableLeft + 6, baseline);

            const string action = "Action Taken";
            var x = (TableSplit + TableRight) / 2 - r.Measure(action, r.TableHead) / 2;
            r.Text(action, r.TableHead, x, baseline);

            return tableTop - HeaderRowHeight;
        }

        private static void DrawGeneralRow(
            GeneralProceedingsRenderer r,
            double rowTop,
            double height,
            IReadOnlyList<string> commentLines,
            IReadOnlyList<string> actionLines)
        {
            var bottom = rowTop - height;

            r.Rect(TableLeft, rowTop, TableRight - TableLeft, height, null, TablePen);
            r.Vertical(TableSplit, rowTop, bottom);

            var baseline = rowTop - CellPadTop;
            if (!string.IsNullOrEmpty(commentLines.Count > 0 ? commentLines[0] : null))
                r.Text("•", r.Body, BulletX, baseline);

            for (var i = 0; i < commentLines.Count; i++)
                r.Text(commentLines[i], r.Body, CommentX, baseline - i * LineStep);

            for (var i = 0; i < actionLines.Count; i++)
                r.Text(actionLines[i], r.Body, ActionX, baseline - i * LineStep);
        }

        // ── Signature block ────────────────────────────────────────────────────

        private static void DrawGeneralSignatures(GeneralProceedingsRenderer r, ProceedingsDataDto data)
        {
            r.Space(GeneralSignaturesGap);
            var y = r.Cursor;
            if (y - GeneralSignatureHeight < Bottom)
            {
                r.NewPage();
                y = r.Cursor;
            }

            r.Text("Approved by:", r.Small, GeneralApprovedX, y);

            r.Line(y - GeneralRule1Offset, GeneralApprovedX, GeneralRuleSeg1Right);
            r.Line(y - GeneralRule1Offset, GeneralRuleSeg2Left, GeneralRuleSeg2Right);
            r.Text("PANEL", r.Panel, GeneralPanelX, y - GeneralPanelRow1Offset);
            r.Text("PANEL", r.Panel, GeneralPanelRightX, y - GeneralPanelRow1Offset);

            r.Line(y - GeneralRule2Offset, GeneralApprovedX, GeneralRuleSeg1Right);
            r.Line(y - GeneralRule2Offset, GeneralRuleSeg2Left, GeneralRuleSeg2Right);
            r.Text("PANEL", r.Panel, GeneralPanelX, y - GeneralPanelRow2Offset);
            r.Text("PANEL", r.Panel, GeneralPanelRightX, y - GeneralPanelRow2Offset);

            r.Text("Noted by:", r.Note, GeneralNotedX, y - GeneralNotedByOffset);
            r.Text($"{data.AdviserName?.Trim()}", r.NoteBold, GeneralNotedX, y - GeneralAdviserLineOffset);
            r.Text("Research Adviser", r.Note, GeneralNotedX, y - GeneralAdviserRoleOffset);

            r.MoveTo(y - GeneralSignatureHeight);
        }
    }
}
