
import React from "react";
import { Cookie } from "lucide-react";

export default function CookiePolicy() {
  return (
    <div className="min-h-screen bg-whitetext-gray-200 px-6 py-16">
      <div className="max-w-4xl mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <Cookie className="text-cyan-400" size={32} />
          <span className="text-cyan-400 font-semibold">OCTOBYTE / LEGAL</span>
        </div>

        <h1 className="text-4xl md:text-5xl font-bold text-black mb-4">
          Cookie Policy
        </h1>
        <p className="text-gray-400 mb-10">
          Last updated: December 5, 2026
        </p>

        <div className="space-y-8 leading-7 text-gray-500">
          <section>
            <h2 className="text-xl font-semibold text-black mb-3">1. Introduction</h2>
            <p>
              OctoByte uses cookies and similar technologies to maintain
              website functionality, improve user experience and support
              security.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-3">2. What Are Cookies?</h2>
            <p>
              Cookies are small text files stored on your browser or
              device. They help websites remember session information
              and user preferences.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-3">3. Types of Cookies</h2>

            <h3 className="font-semibold text-cyan-400 mt-4">Essential Cookies</h3>
            <p>
              Required for core functionality, including authentication,
              login sessions and website security.
            </p>

            <h3 className="font-semibold text-cyan-400 mt-4">Functional Cookies</h3>
            <p>
              Help remember preferences and settings to improve the
              browsing experience.
            </p>

            <h3 className="font-semibold text-cyan-400 mt-4">Analytics Cookies</h3>
            <p>
              If analytics services are integrated, they may collect
              information about website traffic, usage patterns and
              performance.
            </p>

            <h3 className="font-semibold text-cyan-400 mt-4">Third-Party Cookies</h3>
            <p>
              Integrated third-party services may use their own cookies
              according to their respective policies.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-white mb-3">4. Why We Use Cookies</h2>
            <ul className="list-disc pl-6 space-y-2">
              <li>Maintain login sessions.</li>
              <li>Support authentication and security.</li>
              <li>Remember user preferences.</li>
              <li>Improve website functionality.</li>
              <li>Understand platform performance.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-3">5. Managing Cookie Preferences</h2>
            <p>
              Users may manage optional cookies through the cookie
              preference settings provided by OctoByte, where available.
              Users may also manage or delete cookies through their
              browser settings.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-3">6. Session and Persistent Cookies</h2>
            <p>
              Session cookies generally expire when the browser session
              ends. Persistent cookies remain until their expiry date
              or until deleted by the user.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-3">7. Third-Party Services</h2>
            <p>
              Cookies used by third-party services are subject to the
              respective provider's privacy and cookie policies.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-3">8. Policy Updates</h2>
            <p>
              We may update this Cookie Policy as our technology,
              services and legal requirements change.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-3">9. Contact Us</h2>
            <a
              href="mailto:support@octobyte.space"
              className="text-cyan-400 hover:underline"
            >
              support@octobyte.space
            </a>
          </section>
        </div>

        <div className="border-t border-gray-800 mt-12 pt-6 text-sm text-gray-500">
          © 2026 OctoByte. All rights reserved.
        </div>
      </div>
    </div>
  );
}
