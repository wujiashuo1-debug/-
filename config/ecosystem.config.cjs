module.exports = {
  apps: [{
    name: "jia-recruitment",
    cwd: "/home/ubuntu/jia-recruitment",
    script: "node_modules/next/dist/bin/next",
    args: "start --hostname 127.0.0.1 --port 3000",
    interpreter: "/home/ubuntu/.local/node/bin/node",
    instances: 1,
    exec_mode: "fork",
    autorestart: true,
    restart_delay: 3000,
    max_memory_restart: "900M",
    time: true,
    env: {
      NODE_ENV: "production",
      PATH: "/home/ubuntu/.local/node/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
    },
  }],
};
