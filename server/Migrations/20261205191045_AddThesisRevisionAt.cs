using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace server.Migrations
{
    /// <inheritdoc />
    public partial class AddThesisRevisionAt : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "RevisionAt",
                table: "Theses",
                type: "datetime2",
                nullable: true);

            // Backfill rows already sitting "For Revision": they have no stamp,
            // and UpdatedAt is the closest proxy (the status write was the last
            // update). Deleting such a thesis's schedule then restores
            // "Revision" instead of falling back to its RejectedAt stamp.
            migrationBuilder.Sql(
                """
                UPDATE Theses
                SET RevisionAt = UpdatedAt
                WHERE Status = 'Revision' AND RevisionAt IS NULL;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "RevisionAt",
                table: "Theses");
        }
    }
}
