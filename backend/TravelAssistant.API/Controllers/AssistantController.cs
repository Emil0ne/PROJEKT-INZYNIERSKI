using Microsoft.AspNetCore.Mvc;
using TravelAssistant.API.Models.DTOs;
using TravelAssistant.API.Services;

namespace TravelAssistant.API.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AssistantController : ControllerBase
{
    private readonly ITripAssistantService _assistantService;

    public AssistantController(ITripAssistantService assistantService)
    {
        _assistantService = assistantService;
    }

    [HttpPost("ask")]
    [ProducesResponseType(typeof(AskAssistantResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<AskAssistantResponseDto>> Ask(
        [FromBody] AskAssistantRequestDto request,
        CancellationToken cancellationToken)
    {
        var response = await _assistantService.AskAsync(request, cancellationToken);
        return Ok(response);
    }
}