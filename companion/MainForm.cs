using System;
using System.Drawing;
using System.Net;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace MinionRushCommunityCompanion
{
    public sealed class MainForm : Form
    {
        private readonly TextBox _origin;
        private readonly Button _check;
        private readonly Button _events;
        private readonly TextBox _output;
        private readonly Label _status;

        public MainForm()
        {
            Text = "Minion Rush Community Companion";
            StartPosition = FormStartPosition.CenterScreen;
            MinimumSize = new Size(680, 480);
            Size = new Size(820, 580);
            Font = new Font("Segoe UI", 9F);
            BackColor = Color.FromArgb(28, 30, 36);
            ForeColor = Color.White;

            Label heading = new Label();
            heading.Text = "Minion Rush Community";
            heading.Font = new Font("Segoe UI", 17F, FontStyle.Bold);
            heading.ForeColor = Color.White;
            heading.Dock = DockStyle.Top;
            heading.Height = 48;
            heading.Padding = new Padding(12, 8, 0, 0);
            Controls.Add(heading);

            Panel top = new Panel();
            top.Dock = DockStyle.Top;
            top.Height = 92;
            top.Padding = new Padding(12);
            Controls.Add(top);

            Label urlLabel = new Label();
            urlLabel.Text = "Community API HTTPS address:";
            urlLabel.ForeColor = Color.Gainsboro;
            urlLabel.SetBounds(12, 4, 260, 22);
            top.Controls.Add(urlLabel);

            _origin = new TextBox();
            _origin.Text = "https://minion-rush-community-api.onrender.com/";
            _origin.SetBounds(12, 29, 530, 28);
            _origin.Anchor = AnchorStyles.Left | AnchorStyles.Top | AnchorStyles.Right;
            top.Controls.Add(_origin);

            _check = new Button();
            _check.Text = "Check service";
            _check.SetBounds(552, 28, 112, 30);
            _check.Anchor = AnchorStyles.Top | AnchorStyles.Right;
            _check.Click += async delegate { await CheckServiceAsync(); };
            top.Controls.Add(_check);

            _events = new Button();
            _events.Text = "Load events";
            _events.SetBounds(12, 62, 112, 27);
            _events.Click += async delegate { await LoadEventsAsync(); };
            top.Controls.Add(_events);

            _status = new Label();
            _status.Text = "Not checked";
            _status.ForeColor = Color.Khaki;
            _status.SetBounds(136, 64, 500, 24);
            top.Controls.Add(_status);

            _output = new TextBox();
            _output.Multiline = true;
            _output.ReadOnly = true;
            _output.ScrollBars = ScrollBars.Vertical;
            _output.WordWrap = false;
            _output.BackColor = Color.FromArgb(17, 19, 24);
            _output.ForeColor = Color.FromArgb(220, 225, 232);
            _output.Font = new Font("Consolas", 9F);
            _output.Dock = DockStyle.Fill;
            _output.Margin = new Padding(12);
            Controls.Add(_output);

            Label footer = new Label();
            footer.Text = "Companion diagnostic only — does not modify the game or its save files.";
            footer.ForeColor = Color.Silver;
            footer.Dock = DockStyle.Bottom;
            footer.Height = 28;
            footer.TextAlign = ContentAlignment.MiddleCenter;
            Controls.Add(footer);
        }

        private Uri GetBaseUri()
        {
            Uri uri;
            if (!Uri.TryCreate(_origin.Text.Trim(), UriKind.Absolute, out uri) ||
                uri.Scheme != Uri.UriSchemeHttps || !String.IsNullOrEmpty(uri.UserInfo) ||
                !String.IsNullOrEmpty(uri.Query) || !String.IsNullOrEmpty(uri.Fragment) ||
                (uri.AbsolutePath != "/" && uri.AbsolutePath != String.Empty))
                throw new InvalidOperationException("Enter a valid HTTPS origin, for example https://example.com/.");
            return new Uri(uri.GetLeftPart(UriPartial.Authority) + "/");
        }

        private async Task<string> GetAsync(string path)
        {
            Uri baseUri = GetBaseUri();
            Uri target = new Uri(baseUri, path);
            if (target.Scheme != Uri.UriSchemeHttps || target.Host != baseUri.Host)
                throw new InvalidOperationException("The request target failed HTTPS host validation.");

            return await Task.Run(delegate
            {
                HttpWebRequest request = (HttpWebRequest)WebRequest.Create(target);
                request.Method = "GET";
                request.Accept = "application/json";
                request.UserAgent = "MinionRushCommunityCompanion/0.1";
                request.Timeout = 15000;
                request.ReadWriteTimeout = 15000;
                using (HttpWebResponse response = (HttpWebResponse)request.GetResponse())
                using (var stream = response.GetResponseStream())
                using (var reader = new System.IO.StreamReader(stream, Encoding.UTF8))
                    return reader.ReadToEnd();
            });
        }

        private async Task CheckServiceAsync()
        {
            SetBusy(true);
            try
            {
                string json = await GetAsync("api/game/config");
                JavaScriptSerializer parser = new JavaScriptSerializer();
                var data = parser.DeserializeObject(json) as System.Collections.Generic.Dictionary<string, object>;
                if (data == null || !data.ContainsKey("service") ||
                    !String.Equals(Convert.ToString(data["service"]), "minion-rush-community", StringComparison.Ordinal))
                    throw new InvalidOperationException("The endpoint did not identify itself as the expected community service.");

                _status.Text = "Community API responded successfully";
                _status.ForeColor = Color.LightGreen;
                _output.Text = "Service configuration received over HTTPS.\r\n\r\n" + json;
            }
            catch (Exception ex)
            {
                _status.Text = "Service check failed";
                _status.ForeColor = Color.Orange;
                _output.Text = ex.Message;
            }
            finally { SetBusy(false); }
        }

        private async Task LoadEventsAsync()
        {
            SetBusy(true);
            try
            {
                string json = await GetAsync("api/events");
                _status.Text = "Events response received";
                _status.ForeColor = Color.LightGreen;
                _output.Text = json;
            }
            catch (Exception ex)
            {
                _status.Text = "Could not load events";
                _status.ForeColor = Color.Orange;
                _output.Text = ex.Message;
            }
            finally { SetBusy(false); }
        }

        private void SetBusy(bool busy)
        {
            _check.Enabled = !busy;
            _events.Enabled = !busy;
            _origin.Enabled = !busy;
            if (busy) _status.Text = "Connecting securely...";
        }
    }
}
