using HotChocolate.AspNetCore;
using HotChocolate.Language;
using HotChocolate.Types;

var builder = WebApplication.CreateBuilder(args);
builder.Logging.ClearProviders();
builder.WebHost.UseUrls($"http://127.0.0.1:{Environment.GetEnvironmentVariable("PORT")}");
builder.Services
    .AddGraphQLServer()
    .AddDocumentFromFile(Environment.GetEnvironmentVariable("SCHEMA")!)
    .AddType<UrlScalar>()
    .BindRuntimeType<Query>()
    .BindRuntimeType<Mutation>()
    .BindRuntimeType<Item>()
    .BindRuntimeType<Nested>()
    .ModifyOptions(o =>
    {
        o.EnableDefer = true;
        o.EnableStream = true;
#if HC16
        // The schema has its own @tag.
        o.EnableTag = false;
#endif
    })
    // Off by default in production.
    .DisableIntrospection(false)
    .UseAutomaticPersistedOperationPipeline()
    .AddInMemoryOperationDocumentStorage()
#if HC16
    .ModifyRequestOptions(o => Option.Set(o, "AllowErrorHandlingModeOverride", true))
    // Apollo clients send SHA-256 in hexadecimal; the default here is MD5.
    .AddSha256DocumentHashProvider(HashFormat.Hex)
    .ModifyServerOptions(o =>
    {
        Option.Set(o, "EnableQueryRequests", true);
        o.Batching = AllowedBatching.All;
    })
#endif
    ;
#if !HC16
builder.Services.AddSha256DocumentHashProvider(HashFormat.Hex);
#endif
builder.Services.AddMemoryCache();

var app = builder.Build();
app.MapGraphQL();
app.Run();

public class UrlScalar : StringType
{
    public UrlScalar() : base("Url")
    {
        const string url = "https://url.example/spec";
        var type = typeof(ScalarType).GetProperty("SpecifiedBy")!.PropertyType;
        Option.Set(this, "SpecifiedBy", type == typeof(Uri) ? new Uri(url) : url);
    }
}
static class Option
{
    /// <summary>Sets an option by name, because one source has to compile against releases that lack it.</summary>
    public static void Set(object target, string name, object value) =>
        target.GetType().GetProperty(name)?.SetValue(target, value);
}
static class Later
{
    public static async Task<string> Value(string value)
    {
        await Task.Delay(100);
        return value;
    }
}
public class Query
{
    public string Hello() => "world";
    public string? Echo(string? value) => value;
    public Task<string> Slow() => Later.Value("late");
    public Nested Nested() => new();
    public async IAsyncEnumerable<Item> Items()
    {
        foreach (var id in new[] { "1", "2", "3" })
        {
            await Task.Delay(100);
            yield return new Item(id);
        }
    }
    public string? Find(Lookup by) => by.Id ?? by.Name;
    public string? Renamed(string? old, string? @new) => @new ?? old;
    public string Url() => "https://example.com";
}
public class Lookup
{
    public string? Id { get; set; }
    public string? Name { get; set; }
}
public class Mutation
{
    public int Bump() => 1;
}
public record Item(string Id)
{
    public Task<string> Slow() => Later.Value($"late {Id}");
}
public class Nested
{
    public string Ok() => "fine";
    public string Boom() => throw new GraphQLException("boom");
    public Task<string> Slow() => Later.Value("late");
    public Nested Deep() => new();
}
