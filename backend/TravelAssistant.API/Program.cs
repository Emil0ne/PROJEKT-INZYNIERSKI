using TravelAssistant.API.Services;
using TravelAssistant.Data;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllers();
builder.Services.AddHttpClient();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

// Rejestracja bazy danych PostgreSQL (TravelAssistant.Data)
var connectionString = builder.Configuration.GetConnectionString("Default");
if (!string.IsNullOrWhiteSpace(connectionString))
{
    builder.Services.AddTravelAssistantData(connectionString);
}

// Rejestracja serwisu AI
builder.Services.AddScoped<ITravelPlannerService, OpenAiTravelPlannerService>();

builder.Services.AddCors(options =>
{
    options.AddPolicy("FrontendLocalPolicy", policy =>
    {
        policy.WithOrigins(
                "http://localhost:5174",
                "http://localhost:5173",
                "http://localhost:3000"
            )
            .AllowAnyHeader()
            .AllowAnyMethod();
    });
});

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseHttpsRedirection();
app.UseCors("FrontendLocalPolicy");
app.UseAuthorization();
app.MapControllers();

app.Run();