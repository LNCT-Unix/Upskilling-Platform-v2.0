
import React from "react";
import { ShieldCheck } from "lucide-react";

export default function PrivacyPolicy() {
  return (
    <div className="min-h-screen bg-white text-black px-6 py-16">
      <div className="max-w-4xl mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <ShieldCheck className="text-cyan-400" size={32} />
          <span className="text-cyan-400 font-semibold">OCTOBYTE / LEGAL</span>
        </div>

        <h1 className="text-4xl md:text-5xl font-bold text-black mb-4">
          Privacy Policy
        </h1>
        <p className="text-gray-400 mb-10">
          Last updated: December 5, 2026
        </p>

        <div className="space-y-8 leading-7 text-gray-500">
          <section>
            <h2 className="text-xl font-semibold text-black mb-3">1. Introduction</h2>
            <p>
              Welcome to OctoByte, an AI-powered upskilling platform.
              We respect your privacy and are committed to protecting
              your personal information. This policy explains how we
              collect, use, store and protect your information.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-3">2. Information We Collect</h2>
            <p>We may collect the following information:</p>
            <ul className="list-disc pl-6 mt-3 space-y-2">
              <li>Name, email address and account information.</li>
              <li>Login and authentication information.</li>
              <li>Assessment answers and scores.</li>
              <li>Technical skill levels and skill graph data.</li>
              <li>Learning progress and completed topics.</li>
              <li>AI interactions and learning recommendations.</li>
              <li>Mentor and student association information.</li>
              <li>Device, browser and technical information.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-3">3. How We Use Your Information</h2>
            <p>We use your information to:</p>
            <ul className="list-disc pl-6 mt-3 space-y-2">
              <li>Create and manage user accounts.</li>
              <li>Authenticate users securely.</li>
              <li>Conduct diagnostic assessments.</li>
              <li>Identify skill gaps and calculate skill scores.</li>
              <li>Generate personalized learning roadmaps.</li>
              <li>Track learning progress.</li>
              <li>Provide AI-generated feedback and recommendations.</li>
              <li>Enable authorized mentor access.</li>
              <li>Improve platform performance and security.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-3">4. AI-Powered Services</h2>
            <p>
              OctoByte uses AI to generate learning recommendations,
              skill-gap analysis, personalized roadmaps and assessment
              feedback. AI-generated information may occasionally be
              inaccurate or incomplete. Users should independently
              verify important information.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-3">5. Information Sharing</h2>
            <p>
              We do not sell personal information. Information may be
              shared with integrated service providers, authorized
              mentors, or legal authorities where required by law.
              Access is limited according to applicable permissions.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-3">6. Data Security</h2>
            <p>
              We use reasonable security measures, which may include
              secure authentication, password hashing, HTTPS,
              JWT-based authentication and access controls.
              No online system can guarantee absolute security.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-3">7. Data Retention and Deletion</h2>
            <p>
              We retain information only as long as reasonably necessary
              for providing services, maintaining learning records,
              security and legal compliance. Users may request access,
              correction or deletion of their personal information,
              subject to applicable laws.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-3">8. Third-Party Services</h2>
            <p>
              OctoByte may integrate third-party authentication,
              hosting, database, AI and educational services.
              Their information practices are governed by their
              respective policies and applicable agreements.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-3">9. Children's Privacy</h2>
            <p>
              We handle children's personal information in accordance
              with applicable Indian laws, including consent requirements
              where applicable.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-3">10. Policy Updates</h2>
            <p>
              We may update this policy when our services or legal
              requirements change. Updated versions will be published
              on this page.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-3">11. Contact Us</h2>
            <p>
              For privacy-related questions or requests, contact us at:
            </p>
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
