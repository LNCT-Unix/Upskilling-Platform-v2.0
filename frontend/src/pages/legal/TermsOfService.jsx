
import React from "react";
import { FileText } from "lucide-react";

export default function TermsOfService() {
  return (
    <div className="min-h-screen bg-white text-gray-200 px-6 py-16">
      <div className="max-w-4xl mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <FileText className="text-cyan-400" size={32} />
          <span className="text-cyan-400 font-semibold">OCTOBYTE / LEGAL</span>
        </div>

        <h1 className="text-4xl md:text-5xl font-bold text-black mb-4">
          Terms of Service
        </h1>
        <p className="text-gray-400 mb-10">
          Last updated: December 5, 2026
        </p>

        <div className="space-y-8 leading-7 text-gray-500">
          <section>
            <h2 className="text-xl font-semibold text-black mb-3">1. Acceptance of Terms</h2>
            <p>
              By accessing or using OctoByte, you agree to these Terms
              of Service. If you do not agree, please discontinue using
              the platform.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-3">2. About OctoByte</h2>
            <p>
              OctoByte is an AI-powered upskilling platform that helps
              students assess technical skills, identify knowledge gaps,
              follow personalized roadmaps and track learning progress.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-3">3. User Accounts</h2>
            <p>Users agree to:</p>
            <ul className="list-disc pl-6 mt-3 space-y-2">
              <li>Provide accurate registration information.</li>
              <li>Maintain account credential confidentiality.</li>
              <li>Keep account information updated.</li>
              <li>Report unauthorized account access.</li>
              <li>Not share accounts with unauthorized individuals.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-3">4. Acceptable Use</h2>
            <p>Users must not:</p>
            <ul className="list-disc pl-6 mt-3 space-y-2">
              <li>Attempt unauthorized access.</li>
              <li>Upload malicious code.</li>
              <li>Disrupt platform functionality.</li>
              <li>Exploit vulnerabilities without authorization.</li>
              <li>Misuse AI or assessment features.</li>
              <li>Violate applicable laws or intellectual property rights.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-3">5. Assessments and Skill Evaluation</h2>
            <p>
              Assessment results are estimates of current technical
              knowledge and performance. They are not official academic
              grades, professional certifications or guarantees of
              employment readiness.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-3">6. Personalized Learning Roadmaps</h2>
            <p>
              Roadmaps are generated using available assessment results,
              skill levels and learning progress. They are educational
              recommendations and do not guarantee placements,
              internships or employment.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-3">7. AI Services</h2>
            <p>
              AI-generated recommendations, explanations and feedback
              may contain errors. Users should verify important
              information independently and remain responsible for
              decisions based on AI outputs.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-3">8. Mentor Dashboard</h2>
            <p>
              Authorized mentors may access relevant student information
              according to platform permissions. Mentor credentials
              must not be shared with unauthorized individuals.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-3">9. Intellectual Property</h2>
            <p>
              OctoByte branding, logos, interface, software and original
              content are owned by OctoByte or their respective rights
              holders. Unauthorized copying, redistribution or
              commercial exploitation is prohibited.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-3">10. Third-Party Resources</h2>
            <p>
              The platform may provide links to external courses,
              videos and documentation. Third-party resources are
              independently operated and subject to their own terms.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-3">11. Availability and Termination</h2>
            <p>
              We may modify, suspend or discontinue platform features.
              Accounts may be restricted for violations of these terms,
              unauthorized access, security threats or legal requirements.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-3">12. Limitation of Liability</h2>
            <p>
              To the extent permitted by law, OctoByte is not responsible
              for indirect losses resulting from AI-generated content,
              temporary service interruptions or third-party resources.
              Nothing excludes liability that cannot legally be excluded.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-3">13. Privacy</h2>
            <p>
              Your use of OctoByte is also governed by our Privacy Policy
              and Cookie Policy.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-3">14. Governing Law</h2>
            <p>
              These Terms are governed by the laws of India, subject to
              applicable legal requirements and the jurisdiction of
              competent courts.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-semibold text-black mb-3">15. Contact</h2>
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

