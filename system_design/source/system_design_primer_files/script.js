// jQuery(document).ready(function ($) {
//   let currentStep = 1;
//   const totalSteps = 3; // Total steps (update as needed)

//   // Sections and templates data
//   const sections = [
//     {
//       sectionName: "Introduction to the System Design Interview Handbook",
//       templates: [
//         { id: 1, text: "About This Course" },
//         { id: 2, text: "What to Expect" },
//       ],
//     },
//     {
//       sectionName: "System Design 101",
//       templates: [
//         { id: 3, text: "What is System Design?" },
//         { id: 4, text: "The System Design Interview" },
//       ],
//     },
//     {
//       sectionName: "Sending Hireable Signals",
//       templates: [
//         { id: 5, text: "Navigating Trade-Offs" },
//         { id: 6, text: "Communicating for Impact" },
//         { id: 7, text: "Showing Your Vantage Point" },
//         { id: 8, text: "Managing Your Time" },
//       ],
//     },
//     {
//       sectionName: "Getting to the Finish Line",
//       templates: [
//         { id: 9, text: "A Starting Point: The Common 8 (SLIC FAST)" },
//         { id: 10, text: "Getting to the Finish Line with RESHADED" },
//         { id: 11, text: "How to Tackle a Problem You’ve Never Seen Before" },
//       ],
//     },
//     {
//       sectionName: "Mastering the System Design Interview",
//       templates: [
//         { id: 12, text: "Key Takeaways" },
//         { id: 13, text: "Mastering the System Design Interview" },
//       ],
//     },
//   ];

//   function loadTemplate(step) {
//     const container = $("#template-container");

//     // Fade out the current content before loading new content
//     container.fadeOut(200, function () {
//       $.ajax({
//         url: ajaxObject.ajaxUrl,
//         type: "GET",
//         data: { action: "load_step_template", step: step },
//         success: function (response) {
//           if (response.success) {
//             container.html(response.data); // Update the container with new content
//             generateTOC(); // Regenerate the dynamic TOC after loading new content
//             toggleButtons(); // Update button visibility
//             updateActiveTOCLink(); // Update the active TOC link

//             // Fade in the new content
//             container.fadeIn(500); // Adjust duration as needed
//           } else {
//             container.html("<p>You have finished the course!</p>");
//             container.fadeIn(500); // Fade in the 'finished' message
//           }
//         },
//         error: function () {
//           container.html("<p>Error occurred. Please try again.</p>");
//           container.fadeIn(500); // Fade in the error message
//         },
//       });
//     });
//   }

//   // Toggle button visibility based on the current step
//   function toggleButtons() {
//     if (currentStep === 1) {
//       $(".prev-step").hide();
//     } else {
//       $(".prev-step").show();
//     }
//     if (currentStep === totalSteps) {
//       $(".next-step").hide();
//     } else {
//       $(".next-step").show();
//     }
//   }

//   // Generate the main Table of Contents (TOC)
//   function generateMainTOC() {
//     const mainTOC = $("#main-toc-container"); // Your main TOC container
//     mainTOC.empty(); // Clear any existing content

//     // Loop through each section to create the anchor tags
//     sections.forEach((section) => {
//       const sectionHeading = $("<h3></h3>").text(section.sectionName); // Section heading
//       mainTOC.append(sectionHeading);

//       section.templates.forEach((template) => {
//         const anchor = $('<a href="#"></a>')
//           .text(template.text)
//           .data("step", template.id) // Store the template id in the data attribute
//           .on("click", function (event) {
//             event.preventDefault();
//             currentStep = $(this).data("step");
//             loadTemplate(currentStep); // Load the template when clicked
//           });
//         mainTOC.append(anchor).append("<br>"); // Append anchor tag and line break
//       });
//     });
//   }

//   // Update the active link in the Table of Contents
//   function updateActiveTOCLink() {
//     // Find the anchor corresponding to the current step and add the 'active' class
//     $("#main-toc-container a").each(function () {
//       if ($(this).data("step") === currentStep) {
//         $(this).addClass("active"); // Add the active class to the current step anchor
//       } else {
//         $(this).removeClass("active"); // Remove the active class from all other anchors
//       }
//     });
//   }

//   // Generate the dynamic Table of Contents (TOC) for the current section
//   function generateTOC() {
//     const tocList = $("#toc-list"); // Your dynamic TOC container
//     const courseContent = $("#course-content"); // Assuming this is your course content container

//     // Clear the existing TOC
//     tocList.empty();

//     // Get all <h2> headings within the course content
//     const headings = courseContent.find("h2");

//     headings.each(function (index, heading) {
//       if (!heading.id) {
//         heading.id = "section-" + index; // Assign unique IDs to headings
//       }

//       const listItem = $("<li></li>"); // Create list item
//       const link = $('<a href="#"></a>')
//         .text($(heading).text())
//         .attr("href", "#" + heading.id); // Create link for TOC

//       // Add click event to scroll to the heading
//       link.on("click", function (event) {
//         event.preventDefault();
//         $(heading).get(0).scrollIntoView({ behavior: "smooth" });
//         highlightTOCLink($(this)); // Highlight active TOC item
//       });

//       listItem.append(link); // Add the link to the list item
//       tocList.append(listItem); // Add the list item to the TOC
//     });
//   }

//   // Highlight the active TOC link
//   function highlightTOCLink(link) {
//     $("#toc-list a").removeClass("active"); // Remove active class from all links
//     link.addClass("active"); // Add active class to the clicked link
//   }

//   // Previous button click event
//   $(".prev-step").on("click", function () {
//     if (currentStep > 1) {
//       currentStep--;
//       loadTemplate(currentStep);
//     }
//   });

//   // Next button click event
//   $(".next-step").on("click", function () {
//     if (currentStep < totalSteps) {
//       currentStep++;
//       loadTemplate(currentStep);
//     }
//   });

//   // Initialize and load the first template
//   generateMainTOC(); // Generate the main TOC on page load
//   loadTemplate(currentStep); // Initial load of first template
// });
document.addEventListener('DOMContentLoaded', function() {
    const sections = document.querySelectorAll('#course-overview, #what-you-will-learn, #course-content');
    const navLinks = document.querySelectorAll('#course-tabs a');

    function activateLink() {
        let currentIndex = -1;  // Start with an invalid index
        const viewportCenter = window.innerHeight / 2;

        sections.forEach((section, index) => {
            const sectionCenter = section.getBoundingClientRect().top + section.offsetHeight / 2;
            
            // Update currentIndex if section center is closest to viewport center
            if (
                currentIndex === -1 || 
                Math.abs(sectionCenter - viewportCenter) < Math.abs(sections[currentIndex].getBoundingClientRect().top + sections[currentIndex].offsetHeight / 2 - viewportCenter)
            ) {
                currentIndex = index;
            }
        });

        // Ensure currentIndex is valid before applying the active class
        if (currentIndex !== -1 && navLinks[currentIndex]) {
            // Remove active class from all links
            navLinks.forEach(link => link.classList.remove('active'));
            
            // Add active class to the current link
            navLinks[currentIndex].classList.add('active');
        }
    }

    activateLink(); // Call the function on page load
    window.addEventListener('scroll', activateLink); // Update on scroll
});
