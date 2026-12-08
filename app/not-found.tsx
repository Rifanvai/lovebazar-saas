import Link from "next/link";

export default function NotFound() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center px-4 text-center">
      <p className="text-6xl font-extrabold text-gray-200">404</p>
      <h1 className="mt-2 text-2xl font-bold text-gray-900">
        Page not found
      </h1>
      <p className="mt-2 text-gray-600">
        This store or product link does not exist, or it was removed.
      </p>
      <Link
        href="/"
        className="mt-6 inline-block rounded-lg bg-[#F85606] px-6 py-3 font-semibold text-white"
      >
        Go to homepage
      </Link>
    </main>
  );
}
