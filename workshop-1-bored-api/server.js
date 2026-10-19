import express from 'express';

const app = express();
const PORT = 3000;
const BORED_API_URL = 'https://bored-api.appbrewery.com/random';

// Serve index.html and any static files from the project root
app.use(express.static('.'));

// Proxy endpoint — the browser calls this instead of the Bored API directly
app.get('/api/activity', async (req, res) => {
  try {
    const response = await fetch(BORED_API_URL);

    if (!response.ok) {
      return res.status(response.status).json({
        error: `Bored API responded with status ${response.status}`,
      });
    }

    const data = await response.json();
    res.json(data);
  } catch (err) {
    console.error('Failed to fetch from Bored API:', err.message);
    res.status(502).json({ error: 'Could not reach the Bored API. Try again shortly.' });
  }
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
