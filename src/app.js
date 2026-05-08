require('dotenv').config();
const express    = require('express');
const http       = require('http');
const cors       = require('cors');
const { initSocket } = require('./socket');
const healthRouter   = require('./routes/health');

const app    = express();
const server = http.createServer(app);

app.use(cors());
app.use(express.json());

// Routes
app.use('/health', healthRouter);

// Socket.io
initSocket(server);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`WhoWrote server running on port ${PORT}`);
});
