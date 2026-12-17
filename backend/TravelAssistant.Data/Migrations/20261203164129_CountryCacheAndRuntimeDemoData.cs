using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

#pragma warning disable CA1814 // Prefer jagged arrays over multidimensional

namespace TravelAssistant.Data.Migrations
{
    /// <inheritdoc />
    public partial class CountryCacheAndRuntimeDemoData : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DeleteData(
                table: "budget_items",
                keyColumn: "id",
                keyValue: new Guid("c0000000-0000-0000-0000-000000000001"));

            migrationBuilder.DeleteData(
                table: "budget_items",
                keyColumn: "id",
                keyValue: new Guid("c0000000-0000-0000-0000-000000000002"));

            migrationBuilder.DeleteData(
                table: "budget_items",
                keyColumn: "id",
                keyValue: new Guid("c0000000-0000-0000-0000-000000000003"));

            migrationBuilder.DeleteData(
                table: "packing_list_items",
                keyColumn: "id",
                keyValue: new Guid("b0000000-0000-0000-0000-000000000001"));

            migrationBuilder.DeleteData(
                table: "packing_list_items",
                keyColumn: "id",
                keyValue: new Guid("b0000000-0000-0000-0000-000000000002"));

            migrationBuilder.DeleteData(
                table: "packing_list_items",
                keyColumn: "id",
                keyValue: new Guid("b0000000-0000-0000-0000-000000000003"));

            migrationBuilder.DeleteData(
                table: "trip_items",
                keyColumn: "id",
                keyValue: new Guid("a0000000-0000-0000-0000-000000000001"));

            migrationBuilder.DeleteData(
                table: "trip_items",
                keyColumn: "id",
                keyValue: new Guid("a0000000-0000-0000-0000-000000000002"));

            migrationBuilder.DeleteData(
                table: "trip_items",
                keyColumn: "id",
                keyValue: new Guid("a0000000-0000-0000-0000-000000000003"));

            migrationBuilder.DeleteData(
                table: "trip_items",
                keyColumn: "id",
                keyValue: new Guid("a0000000-0000-0000-0000-000000000004"));

            migrationBuilder.DeleteData(
                table: "trip_items",
                keyColumn: "id",
                keyValue: new Guid("a0000000-0000-0000-0000-000000000005"));

            migrationBuilder.DeleteData(
                table: "trip_items",
                keyColumn: "id",
                keyValue: new Guid("a0000000-0000-0000-0000-000000000006"));

            migrationBuilder.DeleteData(
                table: "trip_items",
                keyColumn: "id",
                keyValue: new Guid("a0000000-0000-0000-0000-000000000007"));

            migrationBuilder.DeleteData(
                table: "trip_plans",
                keyColumn: "id",
                keyValue: new Guid("44444444-4444-4444-4444-444444444444"));

            migrationBuilder.DeleteData(
                table: "visited_places",
                keyColumn: "id",
                keyValue: new Guid("e0000000-0000-0000-0000-000000000001"));

            migrationBuilder.DeleteData(
                table: "visited_places",
                keyColumn: "id",
                keyValue: new Guid("e0000000-0000-0000-0000-000000000002"));

            migrationBuilder.DeleteData(
                table: "visited_places",
                keyColumn: "id",
                keyValue: new Guid("e0000000-0000-0000-0000-000000000003"));

            migrationBuilder.DeleteData(
                table: "trip_days",
                keyColumn: "id",
                keyValue: new Guid("d0000000-0000-0000-0000-000000000001"));

            migrationBuilder.DeleteData(
                table: "trip_days",
                keyColumn: "id",
                keyValue: new Guid("d0000000-0000-0000-0000-000000000002"));

            migrationBuilder.DeleteData(
                table: "trip_days",
                keyColumn: "id",
                keyValue: new Guid("d0000000-0000-0000-0000-000000000003"));

            migrationBuilder.DeleteData(
                table: "trip_plans",
                keyColumn: "id",
                keyValue: new Guid("33333333-3333-3333-3333-333333333333"));

            migrationBuilder.DeleteData(
                table: "trip_requests",
                keyColumn: "id",
                keyValue: new Guid("22222222-2222-2222-2222-222222222222"));

            migrationBuilder.CreateTable(
                name: "country_info",
                columns: table => new
                {
                    code = table.Column<string>(type: "character(2)", nullable: false),
                    name = table.Column<string>(type: "character varying(255)", maxLength: 255, nullable: false),
                    flag_url = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    capital = table.Column<string>(type: "character varying(255)", maxLength: 255, nullable: true),
                    languages = table.Column<string[]>(type: "text[]", nullable: false),
                    currencies = table.Column<string>(type: "jsonb", nullable: false),
                    driving_side = table.Column<string>(type: "character varying(5)", maxLength: 5, nullable: true),
                    timezones = table.Column<string[]>(type: "text[]", nullable: false),
                    fetched_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false, defaultValueSql: "CURRENT_TIMESTAMP")
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_country_info", x => x.code);
                    table.CheckConstraint("chk_country_info_code", "code ~ '^[A-Z]{2}$'");
                    table.CheckConstraint("chk_country_info_driving_side", "driving_side IS NULL OR driving_side IN ('left', 'right')");
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "country_info");

            migrationBuilder.InsertData(
                table: "trip_plans",
                columns: new[] { "id", "budget", "created_at", "currency", "destination", "end_date", "generation_ms", "image_url", "lat", "lng", "local_info", "location", "model", "raw_llm_response", "start_date", "summary", "title", "total_estimated_cost", "trip_request_id", "updated_at", "user_id", "zoom" },
                values: new object[] { new Guid("44444444-4444-4444-4444-444444444444"), 3000m, new DateTimeOffset(new DateTime(2026, 11, 18, 0, 0, 0, 0, DateTimeKind.Unspecified), new TimeSpan(0, 0, 0, 0, 0)), "PLN", null, new DateOnly(2027, 4, 12), null, "https://images.unsplash.com/photo-1513635269975-59663e0ac1ad?auto=format&fit=crop&w=800&q=80", 51.507399999999997, -0.1278, null, "Londyn, UK", null, null, new DateOnly(2027, 4, 10), null, "Mecz Chelsea", 0m, null, new DateTimeOffset(new DateTime(2026, 11, 18, 0, 0, 0, 0, DateTimeKind.Unspecified), new TimeSpan(0, 0, 0, 0, 0)), new Guid("11111111-1111-1111-1111-111111111111"), 11 });

            migrationBuilder.InsertData(
                table: "trip_requests",
                columns: new[] { "id", "budget", "companion", "created_at", "currency", "end_date", "interests", "notes", "origin", "pace", "preferences", "start_date", "transport_mode", "user_id" },
                values: new object[] { new Guid("22222222-2222-2222-2222-222222222222"), 4500m, "We dwoje", new DateTimeOffset(new DateTime(2026, 11, 18, 0, 0, 0, 0, DateTimeKind.Unspecified), new TimeSpan(0, 0, 0, 0, 0)), "PLN", new DateOnly(2027, 5, 27), new[] { "monuments", "food", "nature" }, "Chcemy wynająć auto", null, "balanced", null, new DateOnly(2027, 5, 25), null, new Guid("11111111-1111-1111-1111-111111111111") });

            migrationBuilder.InsertData(
                table: "visited_places",
                columns: new[] { "id", "color", "country_code", "display_name", "kind", "lat", "lng", "name", "user_id", "visited_at" },
                values: new object[,]
                {
                    { new Guid("e0000000-0000-0000-0000-000000000001"), null, "PL", "Kraków, Polska", "city", 50.064700000000002, 19.945, "Kraków", new Guid("11111111-1111-1111-1111-111111111111"), new DateTimeOffset(new DateTime(2026, 11, 18, 0, 0, 0, 0, DateTimeKind.Unspecified), new TimeSpan(0, 0, 0, 0, 0)) },
                    { new Guid("e0000000-0000-0000-0000-000000000002"), null, "IT", "Rzym, Włochy", "city", 41.902799999999999, 12.4964, "Rzym", new Guid("11111111-1111-1111-1111-111111111111"), new DateTimeOffset(new DateTime(2026, 11, 18, 0, 0, 0, 0, DateTimeKind.Unspecified), new TimeSpan(0, 0, 0, 0, 0)) },
                    { new Guid("e0000000-0000-0000-0000-000000000003"), null, "ES", "Barcelona, Hiszpania", "city", 41.3874, 2.1686000000000001, "Barcelona", new Guid("11111111-1111-1111-1111-111111111111"), new DateTimeOffset(new DateTime(2026, 11, 18, 0, 0, 0, 0, DateTimeKind.Unspecified), new TimeSpan(0, 0, 0, 0, 0)) }
                });

            migrationBuilder.InsertData(
                table: "trip_plans",
                columns: new[] { "id", "budget", "created_at", "currency", "destination", "end_date", "generation_ms", "image_url", "lat", "lng", "local_info", "location", "model", "raw_llm_response", "start_date", "summary", "title", "total_estimated_cost", "trip_request_id", "updated_at", "user_id", "zoom" },
                values: new object[] { new Guid("33333333-3333-3333-3333-333333333333"), 4500m, new DateTimeOffset(new DateTime(2026, 11, 18, 0, 0, 0, 0, DateTimeKind.Unspecified), new TimeSpan(0, 0, 0, 0, 0)), "PLN", "Sycylia", new DateOnly(2027, 5, 27), null, "https://commons.wikimedia.org/wiki/Special:FilePath/Taormina_Teatro_Greco.jpg?width=800", 37.599899999999998, 14.0154, null, "Sycylia, Włochy", null, null, new DateOnly(2027, 5, 25), "Trzy dni na wschodzie Sycylii: Katania, Taormina i Etna.", "Włoskie Wakacje", 1490m, new Guid("22222222-2222-2222-2222-222222222222"), new DateTimeOffset(new DateTime(2026, 11, 18, 0, 0, 0, 0, DateTimeKind.Unspecified), new TimeSpan(0, 0, 0, 0, 0)), new Guid("11111111-1111-1111-1111-111111111111"), 8 });

            migrationBuilder.InsertData(
                table: "budget_items",
                columns: new[] { "id", "booking_ref", "category", "check_in", "check_out", "cost", "created_at", "currency", "from_airport", "order_index", "title", "to_airport", "trip_plan_id" },
                values: new object[,]
                {
                    { new Guid("c0000000-0000-0000-0000-000000000001"), null, "Loty", null, null, 780m, new DateTimeOffset(new DateTime(2026, 11, 18, 0, 0, 0, 0, DateTimeKind.Unspecified), new TimeSpan(0, 0, 0, 0, 0)), "PLN", "KRK", 0, "Lot KRK → CTA (Ryanair)", "CTA", new Guid("33333333-3333-3333-3333-333333333333") },
                    { new Guid("c0000000-0000-0000-0000-000000000002"), null, "Hotel", new DateOnly(2027, 5, 25), new DateOnly(2027, 5, 27), 920m, new DateTimeOffset(new DateTime(2026, 11, 18, 0, 0, 0, 0, DateTimeKind.Unspecified), new TimeSpan(0, 0, 0, 0, 0)), "PLN", null, 1, "Hotel w Katanii (2 noce)", null, new Guid("33333333-3333-3333-3333-333333333333") },
                    { new Guid("c0000000-0000-0000-0000-000000000003"), null, "Ubezpieczenie", null, null, 60m, new DateTimeOffset(new DateTime(2026, 11, 18, 0, 0, 0, 0, DateTimeKind.Unspecified), new TimeSpan(0, 0, 0, 0, 0)), "PLN", null, 2, "Ubezpieczenie podróżne", null, new Guid("33333333-3333-3333-3333-333333333333") }
                });

            migrationBuilder.InsertData(
                table: "packing_list_items",
                columns: new[] { "id", "category", "is_packed", "item_name", "order_index", "trip_plan_id" },
                values: new object[,]
                {
                    { new Guid("b0000000-0000-0000-0000-000000000001"), "Inne", false, "Paszport / Dowód osobisty", 0, new Guid("33333333-3333-3333-3333-333333333333") },
                    { new Guid("b0000000-0000-0000-0000-000000000002"), "Inne", true, "Ładowarka do telefonu", 1, new Guid("33333333-3333-3333-3333-333333333333") },
                    { new Guid("b0000000-0000-0000-0000-000000000003"), "Inne", false, "Buty trekkingowe na Etnę", 2, new Guid("33333333-3333-3333-3333-333333333333") }
                });

            migrationBuilder.InsertData(
                table: "trip_days",
                columns: new[] { "id", "color", "date", "day_number", "description", "title", "trip_plan_id" },
                values: new object[,]
                {
                    { new Guid("d0000000-0000-0000-0000-000000000001"), "#10b981", new DateOnly(2027, 5, 25), 1, null, "Przylot i Katania", new Guid("33333333-3333-3333-3333-333333333333") },
                    { new Guid("d0000000-0000-0000-0000-000000000002"), "#2563eb", new DateOnly(2027, 5, 26), 2, null, "Taormina", new Guid("33333333-3333-3333-3333-333333333333") },
                    { new Guid("d0000000-0000-0000-0000-000000000003"), "#f59e0b", new DateOnly(2027, 5, 27), 3, null, "Etna", new Guid("33333333-3333-3333-3333-333333333333") }
                });

            migrationBuilder.InsertData(
                table: "trip_items",
                columns: new[] { "id", "description", "end_time", "estimated_cost", "latitude", "location_name", "longitude", "order_index", "start_time", "title", "trip_day_id", "type" },
                values: new object[,]
                {
                    { new Guid("a0000000-0000-0000-0000-000000000001"), null, null, 800m, 37.469800m, "Lotnisko Catania-Fontanarossa", 15.065900m, 0, new TimeOnly(10, 0, 0), "Przylot i odbiór Fiata Pandy", new Guid("d0000000-0000-0000-0000-000000000001"), "transport" },
                    { new Guid("a0000000-0000-0000-0000-000000000002"), null, null, 0m, 37.501600m, "Katania", 15.085300m, 1, new TimeOnly(13, 0, 0), "Targ rybny La Pescheria", new Guid("d0000000-0000-0000-0000-000000000001"), "activity" },
                    { new Guid("a0000000-0000-0000-0000-000000000003"), null, null, 120m, 37.505500m, "Via Etnea, Katania", 15.087000m, 2, new TimeOnly(19, 30, 0), "Kolacja – arancini i granita", new Guid("d0000000-0000-0000-0000-000000000001"), "activity" },
                    { new Guid("a0000000-0000-0000-0000-000000000004"), null, null, 60m, 37.852300m, "Taormina", 15.292200m, 0, new TimeOnly(9, 30, 0), "Teatr Antyczny w Taorminie", new Guid("d0000000-0000-0000-0000-000000000002"), "activity" },
                    { new Guid("a0000000-0000-0000-0000-000000000005"), null, null, 30m, 37.850200m, "Taormina", 15.300600m, 1, new TimeOnly(13, 0, 0), "Isola Bella – plaża", new Guid("d0000000-0000-0000-0000-000000000002"), "activity" },
                    { new Guid("a0000000-0000-0000-0000-000000000006"), null, null, 80m, 37.700600m, "Etna", 14.999000m, 0, new TimeOnly(8, 30, 0), "Dojazd na Etnę (Rifugio Sapienza)", new Guid("d0000000-0000-0000-0000-000000000003"), "transport" },
                    { new Guid("a0000000-0000-0000-0000-000000000007"), null, null, 400m, 37.700000m, "Etna", 14.998000m, 1, new TimeOnly(10, 0, 0), "Kolejka i kratery Silvestri", new Guid("d0000000-0000-0000-0000-000000000003"), "activity" }
                });
        }
    }
}
