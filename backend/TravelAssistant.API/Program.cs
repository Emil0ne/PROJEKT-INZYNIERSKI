using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;
using TravelAssistant.API.Services;
using TravelAssistant.Data;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddControllers();
builder.Services.AddHttpClient();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

var jwtKey = builder.Configuration["Jwt:Key"] ?? "DEV_ONLY_FALLBACK_KEY_CHANGE_IN_PROD_123456";
var jwtIssuer = builder.Configuration["Jwt:Issuer"] ?? "TravelAssistant.API";
var jwtAudience = builder.Configuration["Jwt:Audience"] ?? "TravelAssistant.Client";

builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = jwtIssuer,
            ValidAudience = jwtAudience,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey)),
            ClockSkew = TimeSpan.FromMinutes(1)
        };
    });

builder.Services.AddAuthorization();

var connectionString = builder.Configuration.GetConnectionString("Default");
if (!string.IsNullOrWhiteSpace(connectionString))
{
    builder.Services.AddTravelAssistantData(connectionString);
}

builder.Services.AddScoped<ITravelPlannerService, OpenAiTravelPlannerService>();
builder.Services.AddScoped<ITripAssistantService, TripAssistantService>();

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
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();

app.Run();