// Windows 8.1 Store/APPX helper.
// This is a reusable bridge module; the game's existing login and race UI
// still needs to call these methods from its own code.
using System;
using System.Threading.Tasks;
using Windows.Data.Json;
using Windows.Security.Authentication.Web;
using Windows.Web.Http;
using Windows.Web.Http.Headers;

namespace MinionRush.Community
{
    public sealed class CommunityApi : IDisposable
    {
        // Must match the protocol name registered in the APPX manifest and
        // GAME_CALLBACK_URI on the server.
        public static readonly Uri DefaultCallbackUri = new Uri("minionrush://auth");

        private readonly Uri _origin;
        private readonly HttpClient _http;
        private string _accessToken;

        private CommunityApi(Uri origin, string accessToken)
        {
            _origin = origin;
            _accessToken = accessToken;
            _http = new HttpClient();
            _http.DefaultRequestHeaders.Authorization =
                new HttpCredentialsHeaderValue("Bearer", accessToken);
        }

        // Convenience overload for the callback registered by this package.
        public static Task<CommunityApi> SignInWithDiscordAsync(Uri apiOrigin)
        {
            if (apiOrigin == null) throw new ArgumentNullException("apiOrigin");
            return SignInWithDiscordAsync(apiOrigin, DefaultCallbackUri);
        }

        // Resolve the service directory before starting authentication. The
        // returned origin must remain HTTPS and on the configured host; this
        // prevents an unexpected config response from redirecting game data
        // or credentials to an unrelated server.
        public static async Task<Uri> DiscoverServerOriginAsync(Uri configuredOrigin)
        {
            ValidateHttpsOrigin(configuredOrigin);

            string configJson = await GetPublicConfigJsonAsync(configuredOrigin);
            JsonObject config = JsonObject.Parse(configJson);
            if (config.GetNamedString("service", "") != "minion-rush-community" ||
                config.GetNamedNumber("api_version", 0) != 1)
                throw new InvalidOperationException("The community server returned an unsupported service configuration.");

            JsonObject server = config.GetNamedObject("server");
            string originText = server.GetNamedString("origin", "");
            Uri discovered;
            if (!Uri.TryCreate(originText, UriKind.Absolute, out discovered))
                throw new InvalidOperationException("The community server configuration contains an invalid origin.");

            ValidateHttpsOrigin(discovered);
            if (!String.Equals(configuredOrigin.Host, discovered.Host, StringComparison.OrdinalIgnoreCase) ||
                configuredOrigin.Port != discovered.Port)
                throw new InvalidOperationException("The configured service origin does not match the verified community host.");

            if (!server.GetNamedBoolean("secure", false))
                throw new InvalidOperationException("The community server is not advertising a secure HTTPS origin.");

            return new Uri(discovered.GetLeftPart(UriPartial.Authority) + "/");
        }

        public static async Task<CommunityApi> SignInWithDiscordAsync(
            Uri apiOrigin, Uri callbackUri)
        {
            if (apiOrigin == null || callbackUri == null)
                throw new ArgumentNullException();

            apiOrigin = await DiscoverServerOriginAsync(apiOrigin);
            Uri startUri = new Uri(apiOrigin, "/api/auth/discord?client=game");
            WebAuthenticationResult auth = await WebAuthenticationBroker.AuthenticateAsync(
                WebAuthenticationOptions.None, startUri, callbackUri);

            if (auth.ResponseStatus != WebAuthenticationStatus.Success)
                throw new InvalidOperationException(
                    "Discord sign-in was cancelled or could not complete: " +
                    auth.ResponseStatus.ToString());

            Uri responseUri = new Uri(auth.ResponseData);
            string ticket = GetQueryValue(responseUri, "ticket");
            if (String.IsNullOrEmpty(ticket))
                throw new InvalidOperationException("The sign-in callback did not contain a game ticket.");

            using (HttpClient exchangeClient = new HttpClient())
            {
                JsonObject request = new JsonObject();
                request.Add("ticket", JsonValue.CreateStringValue(ticket));
                HttpResponseMessage response = await exchangeClient.PostAsync(
                    new Uri(apiOrigin, "/api/game/session/exchange"),
                    new HttpStringContent(request.Stringify(),
                        Windows.Storage.Streams.UnicodeEncoding.Utf8,
                        "application/json"));

                string body = await response.Content.ReadAsStringAsync();
                EnsureSuccess(response, body);
                JsonObject result = JsonObject.Parse(body);
                string token = result.GetNamedString("access_token", "");
                if (String.IsNullOrEmpty(token))
                    throw new InvalidOperationException("The server did not return a game access token.");

                return new CommunityApi(apiOrigin, token);
            }
        }

        public static async Task<string> GetPublicConfigJsonAsync(Uri apiOrigin)
        {
            ValidateHttpsOrigin(apiOrigin);
            using (HttpClient client = new HttpClient())
            {
                HttpResponseMessage response = await client.GetAsync(
                    new Uri(apiOrigin, "/api/game/config"));
                string body = await response.Content.ReadAsStringAsync();
                EnsureSuccess(response, body);
                return body;
            }
        }

        private static void ValidateHttpsOrigin(Uri origin)
        {
            if (origin == null || !origin.IsAbsoluteUri ||
                !String.Equals(origin.Scheme, "https", StringComparison.OrdinalIgnoreCase) ||
                String.IsNullOrEmpty(origin.Host) || !String.IsNullOrEmpty(origin.UserInfo) ||
                (origin.AbsolutePath != "/" && origin.AbsolutePath != String.Empty) ||
                !String.IsNullOrEmpty(origin.Query) || !String.IsNullOrEmpty(origin.Fragment))
                throw new ArgumentException("A clean HTTPS server origin is required.", "origin");
        }

        public async Task<string> GetEventsJsonAsync()
        {
            return await GetJsonAsync("/api/events");
        }

        public async Task<string> GetProfileJsonAsync()
        {
            return await GetJsonAsync("/api/me");
        }

        public async Task<string> LogoutAsync()
        {
            HttpResponseMessage response = await _http.PostAsync(
                new Uri(_origin, "/api/logout"),
                new HttpStringContent("{}", Windows.Storage.Streams.UnicodeEncoding.Utf8,
                    "application/json"));
            string body = await response.Content.ReadAsStringAsync();
            EnsureSuccess(response, body);
            return body;
        }

        // Returns the full save-state envelope: hasSave, save, updatedAt, integrity.
        public async Task<string> DownloadSaveJsonAsync()
        {
            return await GetJsonAsync("/api/save");
        }

        // This deliberately requires an explicit call from a confirmed in-game reset action.
        public async Task<string> ResetGameDataAsync()
        {
            JsonObject request = new JsonObject();
            request.Add("confirm", JsonValue.CreateStringValue("RESET_MY_GAME"));
            return await PostJsonAsync("/api/game/reset", request);
        }

        // Pass through the game's captured legacy fields unchanged. The exact
        // original protocol envelope still needs validation against a live client.
        public async Task<string> StartMultiplayerRaceAsync(JsonObject gameRequest)
        {
            return await PostJsonAsync(
                "/public/api_v10/scripts/multiplayer/start_race.php", gameRequest);
        }

        public async Task<string> FinishMultiplayerRaceAsync(JsonObject gameRequest)
        {
            return await PostJsonAsync(
                "/public/api_v10/scripts/multiplayer/end_race.php", gameRequest);
        }

        public async Task<string> StartTimeAttackAsync(JsonObject gameRequest)
        {
            return await PostJsonAsync(
                "/public/api_v10/scripts/time_attack/start_race.php", gameRequest);
        }

        public async Task<string> FinishTimeAttackAsync(JsonObject gameRequest)
        {
            return await PostJsonAsync(
                "/public/api_v10/scripts/time_attack/end_race.php", gameRequest);
        }

        private async Task<string> PostJsonAsync(string path, JsonObject request)
        {
            if (request == null) throw new ArgumentNullException("request");
            HttpResponseMessage response = await _http.PostAsync(
                new Uri(_origin, path),
                new HttpStringContent(request.Stringify(),
                    Windows.Storage.Streams.UnicodeEncoding.Utf8,
                    "application/json"));
            string body = await response.Content.ReadAsStringAsync();
            EnsureSuccess(response, body);
            return body;
        }

        public async Task<string> GetRaceJsonAsync(string raceId)
        {
            if (String.IsNullOrEmpty(raceId))
                throw new ArgumentException("raceId is required.");
            return await GetJsonAsync("/api/races/" + Uri.EscapeDataString(raceId));
        }

        public async Task<string> ListRacesJsonAsync()
        {
            return await GetJsonAsync("/api/races?status=open");
        }

        public async Task<string> UploadSaveJsonAsync(string saveJson)
        {
            if (String.IsNullOrEmpty(saveJson))
                throw new ArgumentException("saveJson is required.");

            JsonObject save = JsonObject.Parse(saveJson);
            JsonObject request = new JsonObject();
            request.Add("save", save);

            HttpResponseMessage response = await _http.PutAsync(
                new Uri(_origin, "/api/save"),
                new HttpStringContent(request.Stringify(),
                    Windows.Storage.Streams.UnicodeEncoding.Utf8,
                    "application/json"));
            string body = await response.Content.ReadAsStringAsync();
            EnsureSuccess(response, body);
            return body;
        }

        private async Task<string> GetJsonAsync(string path)
        {
            HttpResponseMessage response = await _http.GetAsync(new Uri(_origin, path));
            string body = await response.Content.ReadAsStringAsync();
            EnsureSuccess(response, body);
            return body;
        }

        private static void EnsureSuccess(HttpResponseMessage response, string body)
        {
            if (!response.IsSuccessStatusCode)
                throw new InvalidOperationException(
                    "Community server returned HTTP " +
                    ((int)response.StatusCode).ToString() + ": " + body);
        }

        private static string GetQueryValue(Uri uri, string name)
        {
            string query = uri.Query;
            if (query.StartsWith("?")) query = query.Substring(1);
            string[] pairs = query.Split('&');
            foreach (string pair in pairs)
            {
                string[] parts = pair.Split(new char[] { '=' }, 2);
                if (parts.Length == 2 &&
                    Uri.UnescapeDataString(parts[0]) == name)
                    return Uri.UnescapeDataString(parts[1].Replace("+", " "));
            }
            return null;
        }

        public void Dispose()
        {
            if (_http != null) _http.Dispose();
            _accessToken = null;
        }
    }
}
