using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Zirve.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class RemoveLessonMinutes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "minutes",
                table: "lessons");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "minutes",
                table: "lessons",
                type: "integer",
                nullable: false,
                defaultValue: 0);
        }
    }
}
