using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace TravelAssistant.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddBudgetVisitedPlacesAiFields : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "generation_ms",
                table: "trip_plans",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "local_info",
                table: "trip_plans",
                type: "jsonb",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "model",
                table: "trip_plans",
                type: "character varying(50)",
                maxLength: 50,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "budget_items",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false, defaultValueSql: "uuid_generate_v4()"),
                    trip_plan_id = table.Column<Guid>(type: "uuid", nullable: false),
                    title = table.Column<string>(type: "character varying(255)", maxLength: 255, nullable: false),
                    category = table.Column<string>(type: "character varying(30)", maxLength: 30, nullable: false, defaultValue: "Inne"),
                    cost = table.Column<decimal>(type: "numeric(12,2)", precision: 12, scale: 2, nullable: false),
                    currency = table.Column<string>(type: "character(3)", nullable: false, defaultValue: "PLN"),
                    from_airport = table.Column<string>(type: "character varying(10)", maxLength: 10, nullable: true),
                    to_airport = table.Column<string>(type: "character varying(10)", maxLength: 10, nullable: true),
                    check_in = table.Column<DateOnly>(type: "date", nullable: true),
                    check_out = table.Column<DateOnly>(type: "date", nullable: true),
                    booking_ref = table.Column<string>(type: "character varying(50)", maxLength: 50, nullable: true),
                    order_index = table.Column<int>(type: "integer", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_budget_items", x => x.id);
                    table.CheckConstraint("chk_budget_items_category", "category IN ('Loty', 'Hotel', 'Wynajem auta', 'Ubezpieczenie', 'Transport', 'Jedzenie', 'Atrakcje', 'Inne')");
                    table.CheckConstraint("chk_budget_items_cost", "cost >= 0");
                    table.CheckConstraint("chk_budget_items_stay", "check_out IS NULL OR check_in IS NULL OR check_out >= check_in");
                    table.ForeignKey(
                        name: "fk_budget_items_trip_plans_trip_plan_id",
                        column: x => x.trip_plan_id,
                        principalTable: "trip_plans",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "visited_places",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false, defaultValueSql: "uuid_generate_v4()"),
                    user_id = table.Column<Guid>(type: "uuid", nullable: false),
                    name = table.Column<string>(type: "character varying(255)", maxLength: 255, nullable: false),
                    display_name = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    country_code = table.Column<string>(type: "character(2)", nullable: true),
                    kind = table.Column<string>(type: "character varying(20)", maxLength: 20, nullable: false, defaultValue: "city"),
                    lat = table.Column<double>(type: "double precision", nullable: false),
                    lng = table.Column<double>(type: "double precision", nullable: false),
                    color = table.Column<string>(type: "character varying(7)", maxLength: 7, nullable: true),
                    visited_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_visited_places", x => x.id);
                    table.CheckConstraint("chk_visited_places_color", "color IS NULL OR color ~ '^#[0-9A-Fa-f]{6}$'");
                    table.CheckConstraint("chk_visited_places_kind", "kind IN ('city', 'region', 'country', 'other')");
                    table.CheckConstraint("chk_visited_places_lat", "lat BETWEEN -90 AND 90");
                    table.CheckConstraint("chk_visited_places_lng", "lng BETWEEN -180 AND 180");
                    table.ForeignKey(
                        name: "fk_visited_places_users_user_id",
                        column: x => x.user_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.InsertData(
                table: "budget_items",
                columns: new[] { "id", "booking_ref", "category", "check_in", "check_out", "cost", "created_at", "currency", "from_airport", "order_index", "title", "to_airport", "trip_plan_id" },
                values: new object[,]
                {
                    { new Guid("c0000000-0000-0000-0000-000000000001"), null, "Loty", null, null, 780m, new DateTimeOffset(new DateTime(2026, 11, 18, 0, 0, 0, 0, DateTimeKind.Unspecified), new TimeSpan(0, 0, 0, 0, 0)), "PLN", "KRK", 0, "Lot KRK → CTA (Ryanair)", "CTA", new Guid("33333333-3333-3333-3333-333333333333") },
                    { new Guid("c0000000-0000-0000-0000-000000000002"), null, "Hotel", new DateOnly(2027, 5, 25), new DateOnly(2027, 5, 27), 920m, new DateTimeOffset(new DateTime(2026, 11, 18, 0, 0, 0, 0, DateTimeKind.Unspecified), new TimeSpan(0, 0, 0, 0, 0)), "PLN", null, 1, "Hotel w Katanii (2 noce)", null, new Guid("33333333-3333-3333-3333-333333333333") },
                    { new Guid("c0000000-0000-0000-0000-000000000003"), null, "Ubezpieczenie", null, null, 60m, new DateTimeOffset(new DateTime(2026, 11, 18, 0, 0, 0, 0, DateTimeKind.Unspecified), new TimeSpan(0, 0, 0, 0, 0)), "PLN", null, 2, "Ubezpieczenie podróżne", null, new Guid("33333333-3333-3333-3333-333333333333") }
                });

            migrationBuilder.UpdateData(
                table: "trip_plans",
                keyColumn: "id",
                keyValue: new Guid("33333333-3333-3333-3333-333333333333"),
                columns: new[] { "generation_ms", "local_info", "model" },
                values: new object[] { null, null, null });

            migrationBuilder.UpdateData(
                table: "trip_plans",
                keyColumn: "id",
                keyValue: new Guid("44444444-4444-4444-4444-444444444444"),
                columns: new[] { "generation_ms", "local_info", "model" },
                values: new object[] { null, null, null });

            migrationBuilder.InsertData(
                table: "visited_places",
                columns: new[] { "id", "color", "country_code", "display_name", "kind", "lat", "lng", "name", "user_id", "visited_at" },
                values: new object[,]
                {
                    { new Guid("e0000000-0000-0000-0000-000000000001"), null, "PL", "Kraków, Polska", "city", 50.064700000000002, 19.945, "Kraków", new Guid("11111111-1111-1111-1111-111111111111"), new DateTimeOffset(new DateTime(2026, 11, 18, 0, 0, 0, 0, DateTimeKind.Unspecified), new TimeSpan(0, 0, 0, 0, 0)) },
                    { new Guid("e0000000-0000-0000-0000-000000000002"), null, "IT", "Rzym, Włochy", "city", 41.902799999999999, 12.4964, "Rzym", new Guid("11111111-1111-1111-1111-111111111111"), new DateTimeOffset(new DateTime(2026, 11, 18, 0, 0, 0, 0, DateTimeKind.Unspecified), new TimeSpan(0, 0, 0, 0, 0)) },
                    { new Guid("e0000000-0000-0000-0000-000000000003"), null, "ES", "Barcelona, Hiszpania", "city", 41.3874, 2.1686000000000001, "Barcelona", new Guid("11111111-1111-1111-1111-111111111111"), new DateTimeOffset(new DateTime(2026, 11, 18, 0, 0, 0, 0, DateTimeKind.Unspecified), new TimeSpan(0, 0, 0, 0, 0)) }
                });

            migrationBuilder.CreateIndex(
                name: "ix_budget_items_trip_plan_id_order_index",
                table: "budget_items",
                columns: new[] { "trip_plan_id", "order_index" });

            migrationBuilder.CreateIndex(
                name: "uq_visited_places_user_point",
                table: "visited_places",
                columns: new[] { "user_id", "lat", "lng" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "budget_items");

            migrationBuilder.DropTable(
                name: "visited_places");

            migrationBuilder.DropColumn(
                name: "generation_ms",
                table: "trip_plans");

            migrationBuilder.DropColumn(
                name: "local_info",
                table: "trip_plans");

            migrationBuilder.DropColumn(
                name: "model",
                table: "trip_plans");
        }
    }
}
