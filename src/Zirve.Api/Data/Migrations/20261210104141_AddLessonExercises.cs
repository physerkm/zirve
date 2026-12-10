using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Zirve.Api.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddLessonExercises : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "exercises",
                table: "lessons",
                type: "jsonb",
                nullable: false,
                defaultValueSql: "'[]'::jsonb");

            migrationBuilder.AddColumn<string>(
                name: "exercises_en",
                table: "lessons",
                type: "jsonb",
                nullable: false,
                defaultValueSql: "'[]'::jsonb");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "exercises",
                table: "lessons");

            migrationBuilder.DropColumn(
                name: "exercises_en",
                table: "lessons");
        }
    }
}
