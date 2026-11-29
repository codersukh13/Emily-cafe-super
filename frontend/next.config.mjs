// /** @type {import('next').NextConfig} */
// const nextConfig = {
//   async rewrites() {
//     return [
//       {
//         source: '/api/:path*',
//         destination: 'http://localhost:4000/api/:path*',
//       },
//     ];
//   },
// };

// export default nextConfig;
const backendUrl = process.env.BACKEND_URL || 'http://localhost:4000';
const nextConfig = {
  async rewrites() {
    return [
      { source: '/api/:path*', destination: `${backendUrl}/api/:path*` },
      { source: '/uploads/:path*', destination: `${backendUrl}/uploads/:path*` },
    ];
  },
};
export default nextConfig;
